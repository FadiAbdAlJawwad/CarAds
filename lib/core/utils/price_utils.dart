import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../extension/app_sizes.dart';

/// Parses a stored car listing price (stored in thousands, e.g. "27" -> 27000).
/// Returns 0 if null, invalid, or negative.
int parseCarPriceAed(String? stored) {
  if (stored == null) return 0;
  final val = int.tryParse(stored.trim());
  if (val == null || val <= 0) return 0;
  return val * 1000;
}

/// Parses a stored rent request price (stored in whole AED, e.g. "27000" -> 27000).
/// Returns 0 if null, invalid, or negative.
int parseRequestPriceAed(String? stored) {
  if (stored == null) return 0;
  final parsed =
      int.tryParse(stored.trim()) ?? double.tryParse(stored.trim())?.round();
  if (parsed == null || parsed <= 0) return 0;
  return parsed;
}

/// Started rental days with one hour of grace, at least one.
/// Mirrors `rentalDays` in `firestore.rules` and `server/Code.gs`.
int rentalDays(DateTime start, DateTime end) {
  const hourMs = Duration.millisecondsPerHour;
  const dayMs = Duration.millisecondsPerDay;
  final ms = end.millisecondsSinceEpoch - start.millisecondsSinceEpoch;
  final days = ((ms - hourMs) / dayMs).ceil();
  return days < 1 ? 1 : days;
}

/// Pure core function formatting AED prices into standard Western digits with localized text.
String formatAedCore(
  int amount, {
  required String languageCode,
  required String currencyLabel,
  required String thousandSuffix,
  bool compact = false,
}) {
  if (compact && amount.abs() >= 1000) {
    final thousands = amount / 1000;
    final numToFormat =
        thousands == thousands.toInt() ? thousands.toInt() : thousands;
    final formattedNumber = NumberFormat('#,##0.##', 'en').format(numToFormat);
    final isArabic = languageCode == 'ar';
    if (isArabic) {
      return '$formattedNumber $thousandSuffix $currencyLabel';
    } else {
      return '$formattedNumber$thousandSuffix $currencyLabel';
    }
  } else {
    final formattedNumber = NumberFormat('#,##0', 'en').format(amount);
    return '$formattedNumber $currencyLabel';
  }
}

/// Thin BuildContext wrapper around [formatAedCore].
String formatAed(
  BuildContext context,
  int amount, {
  bool compact = false,
  bool perDay = false,
}) {
  final loc = context.loc;
  final langCode = Localizations.localeOf(context).languageCode;
  final currencyLabel = perDay ? loc.aedPerDay : loc.aed;
  final thousandSuffix = loc.thousandSuffix;
  return formatAedCore(
    amount,
    languageCode: langCode,
    currencyLabel: currencyLabel,
    thousandSuffix: thousandSuffix,
    compact: compact,
  );
}
