import 'package:car_ads/core/utils/stripe_utils.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('toStripeMinorUnits', () {
    test('converts positive AED amount to minor units (fils)', () {
      expect(toStripeMinorUnits(27000), 2700000);
    });

    test('returns 0 for 0 AED', () {
      expect(toStripeMinorUnits(0), 0);
    });

    test('throws ArgumentError for negative amounts', () {
      expect(() => toStripeMinorUnits(-100), throwsArgumentError);
    });
  });
}
