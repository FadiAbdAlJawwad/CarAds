import 'dart:convert';

import 'package:car_ads/core/constant/api_constants.dart';
import 'package:firebase_auth/firebase_auth.dart' show FirebaseAuth;
import 'package:http/http.dart' as http;

/// Error code returned by the backend, such as `unauthenticated`.
class BackendException implements Exception {
  const BackendException(this.code);

  final String code;

  @override
  String toString() => 'BackendException: $code';
}

/// Calls the Apps Script backend in `server/` as the signed-in user.
class BackendClient {
  BackendClient({
    http.Client? httpClient,
    Future<String?> Function()? idToken,
    Uri? url,
  }) : _http = httpClient ?? http.Client(),
       _idToken = idToken ?? _currentUserToken,
       _url = url;

  final http.Client _http;
  final Future<String?> Function() _idToken;
  final Uri? _url;

  static const Duration _timeout = Duration(seconds: 60);

  static Future<String?> _currentUserToken() async =>
      FirebaseAuth.instance.currentUser?.getIdToken();

  Future<Map<String, dynamic>> call(
    String action, [
    Map<String, dynamic> parameters = const {},
  ]) async {
    final token = await _idToken();
    if (token == null) throw const BackendException('unauthenticated');

    // The token travels in the body: Apps Script cannot read request headers.
    var response = await _http
        .post(
          _url ?? Uri.parse(ApiConstants.apiUrl),
          headers: const {'Content-Type': 'application/json'},
          body: jsonEncode({
            ...parameters,
            'action': action,
            'idToken': token,
          }),
        )
        .timeout(_timeout);

    // Apps Script runs the action, then redirects to the stored output.
    final location = response.headers['location'];
    if (response.statusCode == 302 && location != null) {
      response = await _http.get(Uri.parse(location)).timeout(_timeout);
    }
    if (response.statusCode != 200) {
      throw BackendException('http_${response.statusCode}');
    }

    final Object? body;
    try {
      body = jsonDecode(response.body);
    } on FormatException {
      throw const BackendException('bad_response');
    }
    if (body is! Map<String, dynamic>) {
      throw const BackendException('bad_response');
    }
    if (body['status'] != 'success') {
      throw BackendException(body['message']?.toString() ?? 'unknown');
    }
    return body;
  }
}
