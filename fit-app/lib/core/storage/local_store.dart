import 'package:shared_preferences/shared_preferences.dart';

/// Small key/value store for caches, drafts and the offline write queue.
abstract class LocalStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class PrefsLocalStore implements LocalStore {
  SharedPreferences? _p;
  Future<SharedPreferences> get _prefs async =>
      _p ??= await SharedPreferences.getInstance();

  @override
  Future<String?> read(String key) async => (await _prefs).getString(key);
  @override
  Future<void> write(String key, String value) async =>
      (await _prefs).setString(key, value);
  @override
  Future<void> delete(String key) async => (await _prefs).remove(key);
}

class MemoryLocalStore implements LocalStore {
  final Map<String, String> data = {};
  @override
  Future<String?> read(String key) async => data[key];
  @override
  Future<void> write(String key, String value) async => data[key] = value;
  @override
  Future<void> delete(String key) async => data.remove(key);
}
