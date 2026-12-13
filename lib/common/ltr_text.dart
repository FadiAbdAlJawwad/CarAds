import 'package:flutter/material.dart';

/// Wraps a [Text] widget with [TextDirection.ltr] so LTR text (like phone numbers)
/// renders correctly under RTL locales.
Widget ltrText(String text, {TextStyle? style}) {
  return Directionality(
    textDirection: TextDirection.ltr,
    child: Text(text, style: style),
  );
}
