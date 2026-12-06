import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

/// Every failure the UI sees. `message` is always plain language, safe to show.
class ApiException implements Exception {
  const ApiException({
    required this.message,
    this.statusCode,
    this.code,
    this.details = const [],
  });

  final String message;
  final int? statusCode;
  final String? code;
  final List<String> details;

  bool get isOffline => statusCode == null;
  bool get isAuthFailure => statusCode == 401;
  bool get isConflict => statusCode == 409;
  bool get isForbidden => statusCode == 403;

  static ApiException wrap(Object e) {
    if (e is ApiException) return e;
    if (e is DioException) return ApiException.fromDio(e);
    // Not a server error: keep the real cause visible while developing.
    debugPrint('[ApiException.wrap] unexpected ${e.runtimeType}: $e');
    return const ApiException(
        message: 'Something went wrong. Please try again.');
  }

  factory ApiException.fromDio(DioException e) {
    final res = e.response;
    final status = res?.statusCode;
    final data = res?.data;

    String? serverMsg;
    String? code;
    var details = <String>[];
    if (data is Map) {
      final m = data['message'];
      if (m is String) serverMsg = m;
      if (m is List) serverMsg = m.join('\n');
      final c = data['error'];
      if (c is String) code = c;
      final d = data['details'];
      if (d is List) details = d.map((x) => x.toString()).toList();
    }

    if (status == null) {
      final timeout = e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.receiveTimeout;
      return ApiException(
        message: timeout
            ? 'The server is taking too long to answer. Please try again.'
            : "Can't reach the server. Check your connection and try again.",
      );
    }

    final String msg;
    if (status == 400 || status == 422) {
      msg = details.isNotEmpty
          ? details.join('\n')
          : (serverMsg ??
              "That didn't look right. Please check and try again.");
    } else if (status == 401) {
      msg = serverMsg ?? 'Please sign in again.';
    } else if (status == 403) {
      msg = serverMsg ?? "You don't have access to that.";
    } else if (status == 404) {
      msg = serverMsg ?? "We couldn't find that.";
    } else if (status == 409) {
      msg = serverMsg ?? 'That conflicts with something that already exists.';
    } else if (status == 429) {
      msg = 'Too many attempts. Please wait a minute and try again.';
    } else if (status >= 500) {
      msg = 'Something went wrong on our side. Please try again.';
    } else {
      msg = serverMsg ?? 'Something went wrong. Please try again.';
    }
    return ApiException(
        message: msg, statusCode: status, code: code, details: details);
  }

  @override
  String toString() => 'ApiException($statusCode): $message';
}
