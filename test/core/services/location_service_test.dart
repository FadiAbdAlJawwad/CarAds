import 'package:car_ads/core/services/location_service.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('formatAddress', () {
    test('joins all present address parts with comma', () {
      expect(
        formatAddress('Salah Al Deen', 'Dubai', 'UAE'),
        'Salah Al Deen, Dubai, UAE',
      );
    });

    test('drops null or empty middle part', () {
      expect(
        formatAddress('Salah Al Deen', null, 'UAE'),
        'Salah Al Deen, UAE',
      );
      expect(
        formatAddress('Salah Al Deen', '   ', 'UAE'),
        'Salah Al Deen, UAE',
      );
    });

    test('returns empty string when all parts are null or empty', () {
      expect(formatAddress(null, null, null), '');
      expect(formatAddress('', '   ', null), '');
    });
  });
}
