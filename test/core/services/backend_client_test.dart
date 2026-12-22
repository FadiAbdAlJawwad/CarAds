import 'dart:convert';

import 'package:car_ads/core/services/backend_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  final url = Uri.parse('https://api.test/exec');

  BackendClient client(
    MockClientHandler handler, {
    String? token = 'token',
  }) => BackendClient(
    httpClient: MockClient(handler),
    idToken: () async => token,
    url: url,
  );

  Matcher throwsCode(String code) => throwsA(
    isA<BackendException>().having((e) => e.code, 'code', code),
  );

  test('sends the action and ID token, and follows the redirect', () async {
    final backend = client((request) async {
      if (request.url == url) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body, {
          'orderId': 'o1',
          'action': 'createPayment',
          'idToken': 'token',
        });
        return http.Response('', 302, headers: {'location': '$url/out'});
      }
      expect(request.method, 'GET');
      return http.Response('{"status":"success","client_secret":"s"}', 200);
    });

    final result = await backend.call('createPayment', {'orderId': 'o1'});
    expect(result['client_secret'], 's');
  });

  test('does not send a request without a signed-in user', () async {
    final backend = client(
      (_) async => fail('must not be called'),
      token: null,
    );
    await expectLater(backend.call('notify'), throwsCode('unauthenticated'));
  });

  test('parameters cannot replace the token', () async {
    final backend = client((request) async {
      final body = jsonDecode(request.body) as Map<String, dynamic>;
      expect(body['idToken'], 'token');
      return http.Response('{"status":"success"}', 200);
    });
    await backend.call('notify', {'idToken': 'forged'});
  });

  test('turns backend, HTTP and format errors into exceptions', () async {
    Future<void> expectCode(http.Response response, String code) =>
        expectLater(
          client((_) async => response).call('notify'),
          throwsCode(code),
        );

    await expectCode(
      http.Response('{"status":"error","message":"forbidden"}', 200),
      'forbidden',
    );
    await expectCode(http.Response('', 500), 'http_500');
    await expectCode(http.Response('<html>', 200), 'bad_response');
  });
}
