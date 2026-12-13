import 'package:car_ads/core/utils/display_labels.dart';
import 'package:car_ads/generated/l10n.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('localizedGearType and localizedRequestStatus under ar locale return Arabic strings', (tester) async {
    late String gearText;
    late String statusText;

    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('ar'),
        localizationsDelegates: const [
          S.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: S.delegate.supportedLocales,
        home: Builder(
          builder: (context) {
            gearText = localizedGearType(context, 'automatic');
            statusText = localizedRequestStatus(context, 'pending');
            return Column(
              children: [
                Text(gearText),
                Text(statusText),
              ],
            );
          },
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(gearText, 'أوتوماتيك');
    expect(statusText, 'قيد الانتظار');
    expect(find.text('أوتوماتيك'), findsOneWidget);
    expect(find.text('قيد الانتظار'), findsOneWidget);
  });
}
