/// Access + refresh token pair.
class TokenPair {
  const TokenPair({
    required this.accessToken,
    required this.refreshToken,
    this.accessExpiresAt,
  });

  final String accessToken;
  final String refreshToken;
  final DateTime? accessExpiresAt;

  /// From the API: `{ accessToken, refreshToken, expiresIn (seconds), tokenType }`.
  factory TokenPair.fromApi(Map<String, dynamic> j, {DateTime? now}) {
    final secs = (j['expiresIn'] as num?)?.toInt();
    return TokenPair(
      accessToken: j['accessToken'] as String,
      refreshToken: j['refreshToken'] as String,
      accessExpiresAt: secs == null
          ? null
          : (now ?? DateTime.now()).add(Duration(seconds: secs)),
    );
  }

  factory TokenPair.fromStored(Map<String, dynamic> j) => TokenPair(
        accessToken: j['a'] as String,
        refreshToken: j['r'] as String,
        accessExpiresAt:
            j['e'] == null ? null : DateTime.parse(j['e'] as String),
      );

  Map<String, dynamic> toStored() => {
        'a': accessToken,
        'r': refreshToken,
        'e': accessExpiresAt?.toIso8601String(),
      };
}

/// Where a token pair lives. `main` is the signed-in user (coach or client).
/// `imp` is the coach acting as a client; it is a separate server-side session.
enum Slot { main, imp }
