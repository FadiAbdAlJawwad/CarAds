import 'package:car_ads/common/ltr_text.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('ltrText forces LTR text direction inside RTL parent', (tester) async {
    await tester.pumpWidget(
      Directionality(
        textDirection: TextDirection.rtl,
        child: MediaQuery(
          data: const MediaQueryData(),
          child: ltrText('+971501234567'),
        ),
      ),
    );

    expect(find.text('+971501234567'), findsOneWidget);

    final Directionality dirWidget = tester.widget(
      find.ancestor(
        of: find.text('+971501234567'),
        matching: find.byType(Directionality),
      ).first,
    );
    expect(dirWidget.textDirection, TextDirection.ltr);
  });
}
