import 'package:dio/dio.dart';

import '../auth/token_models.dart';
import '../auth/token_refresher.dart';
import '../auth/token_vault.dart';
import 'api_exception.dart';

/// `{ success, message, data, meta? }` unwrapped.
class ApiResult {
  const ApiResult(this.data, this.meta);
  final dynamic data;
  final Map<String, dynamic>? meta;

  List<dynamic> get list => data is List ? data as List<dynamic> : const [];
  Map<String, dynamic> get map =>
      data is Map ? Map<String, dynamic>.from(data as Map) : const {};
}

Dio buildBareDio(String baseUrl) => Dio(BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 30),
      sendTimeout: const Duration(seconds: 30),
      headers: {'Accept': 'application/json'},
    ));

/// Calls POST /auth/refresh on a Dio with no interceptors, so it can never
/// trigger itself.
RefreshCall buildRefreshCall(Dio bare) => (String refreshToken) async {
      try {
        final res = await bare
            .post('/auth/refresh', data: {'refreshToken': refreshToken});
        final body = res.data;
        if (body is Map && body['data'] is Map) {
          return TokenPair.fromApi(
              Map<String, dynamic>.from(body['data'] as Map));
        }
        throw const RefreshRejected();
      } on DioException catch (e) {
        final s = e.response?.statusCode;
        if (s == 400 || s == 401 || s == 403) throw const RefreshRejected();
        rethrow; // network / 5xx / 429: transient
      }
    };

/// Adds the bearer token and, on a 401, refreshes ONCE (single-flight) and retries.
class AuthInterceptor extends Interceptor {
  AuthInterceptor(
      {required this.vault, required this.refresher, required this.dio});

  final TokenVault vault;
  final TokenRefresher refresher;
  final Dio dio;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (options.extra['noAuth'] != true) {
      final token = vault.active?.accessToken;
      if (token != null) {
        options.headers['Authorization'] = 'Bearer $token';
        options.extra['sentToken'] = token;
        options.extra['slot'] = vault.activeSlot.name;
      }
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
      DioException err, ErrorInterceptorHandler handler) async {
    final req = err.requestOptions;
    final sent = req.extra['sentToken'] as String?;
    final slotName = req.extra['slot'] as String?;
    final shouldTry = err.response?.statusCode == 401 &&
        sent != null &&
        slotName != null &&
        req.extra['noAuth'] != true &&
        req.extra['noRefresh'] != true &&
        req.extra['retried'] != true;
    if (!shouldTry) return handler.next(err);

    try {
      final pair = await refresher.refresh(Slot.values.byName(slotName), sent);
      if (pair == null) return handler.next(err);
      req.headers['Authorization'] = 'Bearer ${pair.accessToken}';
      req.extra['retried'] = true;
      req.extra['sentToken'] = pair.accessToken;
      final response = await dio.fetch<dynamic>(req);
      return handler.resolve(response);
    } on DioException catch (e) {
      return handler.next(e);
    } catch (_) {
      return handler.next(err);
    }
  }
}

/// Thin typed wrapper: unwraps the envelope and turns every failure into [ApiException].
class Api {
  Api(this.dio);
  final Dio dio;

  Future<ApiResult> request(
    String method,
    String path, {
    Object? body,
    Map<String, dynamic>? query,
    bool auth = true,
    bool noRefresh = false,
    Map<String, dynamic>? headers,
    Duration? timeout,
  }) async {
    try {
      final res = await dio.request<dynamic>(
        path,
        data: body,
        queryParameters: query,
        options: Options(
          method: method,
          headers: headers,
          sendTimeout: timeout,
          receiveTimeout: timeout,
          extra: {'noAuth': !auth, 'noRefresh': noRefresh},
        ),
      );
      final m = res.data;
      if (m is Map && m['success'] == true) {
        final meta = m['meta'];
        return ApiResult(
            m['data'], meta is Map ? Map<String, dynamic>.from(meta) : null);
      }
      return const ApiResult(null, null);
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<ApiResult> get(String path, {Map<String, dynamic>? query}) =>
      request('GET', path, query: query);
  Future<ApiResult> post(String path, {Object? body}) =>
      request('POST', path, body: body);
  Future<ApiResult> put(String path, {Object? body}) =>
      request('PUT', path, body: body);
  Future<ApiResult> patch(String path, {Object? body}) =>
      request('PATCH', path, body: body);
  Future<ApiResult> delete(String path) => request('DELETE', path);
}
