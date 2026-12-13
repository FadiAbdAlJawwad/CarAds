import 'package:flutter_test/flutter_test.dart';
import 'package:car_ads/core/utils/price_utils.dart';

void main() {
  group('parseCarPriceAed', () {
    test('parses thousands correctly', () {
      expect(parseCarPriceAed('27'), 27000);
      expect(parseCarPriceAed('1000'), 1000000);
    });

    test('returns 0 for null, invalid, or negative values', () {
      expect(parseCarPriceAed(null), 0);
      expect(parseCarPriceAed('abc'), 0);
      expect(parseCarPriceAed('-5'), 0);
      expect(parseCarPriceAed('0'), 0);
    });
  });

  group('parseRequestPriceAed', () {
    test('parses whole AED price correctly', () {
      expect(parseRequestPriceAed('27000'), 27000);
    });

    test('returns 0 for null, invalid, or negative values', () {
      expect(parseRequestPriceAed(null), 0);
      expect(parseRequestPriceAed('abc'), 0);
      expect(parseRequestPriceAed('-5'), 0);
      expect(parseRequestPriceAed('0'), 0);
    });
  });

  group('formatAedCore', () {
    test('formats English non-compact and compact', () {
      expect(
        formatAedCore(
          27000,
          languageCode: 'en',
          currencyLabel: 'AED',
          thousandSuffix: 'K',
          compact: false,
        ),
        '27,000 AED',
      );
      expect(
        formatAedCore(
          27000,
          languageCode: 'en',
          currencyLabel: 'AED',
          thousandSuffix: 'K',
          compact: true,
        ),
        '27K AED',
      );
    });

    test('formats Arabic non-compact and compact using Western digits', () {
      expect(
        formatAedCore(
          27000,
          languageCode: 'ar',
          currencyLabel: 'درهم',
          thousandSuffix: 'ألف',
          compact: false,
        ),
        '27,000 درهم',
      );
      expect(
        formatAedCore(
          27000,
          languageCode: 'ar',
          currencyLabel: 'درهم',
          thousandSuffix: 'ألف',
          compact: true,
        ),
        '27 ألف درهم',
      );
    });

    test('handles small and zero values correctly', () {
      expect(
        formatAedCore(
          500,
          languageCode: 'en',
          currencyLabel: 'AED',
          thousandSuffix: 'K',
          compact: true,
        ),
        '500 AED',
      );
      expect(
        formatAedCore(
          0,
          languageCode: 'en',
          currencyLabel: 'AED',
          thousandSuffix: 'K',
          compact: true,
        ),
        '0 AED',
      );
    });
  });
}
