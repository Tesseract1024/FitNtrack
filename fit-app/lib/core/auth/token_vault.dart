import 'dart:convert';

import 'token_models.dart';
import 'token_store.dart';

/// In-memory view of the two token slots, persisted through a [TokenStore].
/// Requests always use [active]: the impersonation slot when present, else main.
class TokenVault {
  TokenVault(this._store);
  final TokenStore _store;

  TokenPair? _main;
  TokenPair? _imp;

  static String _key(Slot s) => 'tokens.${s.name}';

  Future<void> load() async {
    _main = _decode(await _store.read(_key(Slot.main)));
    _imp = _decode(await _store.read(_key(Slot.imp)));
  }

  TokenPair? get(Slot s) => s == Slot.main ? _main : _imp;
  Slot get activeSlot => _imp != null ? Slot.imp : Slot.main;
  TokenPair? get active => _imp ?? _main;

  Future<void> set(Slot s, TokenPair pair) async {
    if (s == Slot.main) {
      _main = pair;
    } else {
      _imp = pair;
    }
    await _store.write(_key(s), jsonEncode(pair.toStored()));
  }

  Future<void> clear(Slot s) async {
    if (s == Slot.main) {
      _main = null;
    } else {
      _imp = null;
    }
    await _store.delete(_key(s));
  }

  Future<void> clearAll() async {
    await clear(Slot.imp);
    await clear(Slot.main);
    await deleteMeta('user.main');
    await deleteMeta('user.imp');
    await deleteMeta('imp.meta');
  }

  Future<String?> readMeta(String key) => _store.read(key);
  Future<void> writeMeta(String key, String value) => _store.write(key, value);
  Future<void> deleteMeta(String key) => _store.delete(key);

  TokenPair? _decode(String? raw) {
    if (raw == null) return null;
    try {
      return TokenPair.fromStored(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }
}
