import 'package:flutter_dotenv/flutter_dotenv.dart';

class ApiConstants {
  ApiConstants._();

  /// Web app URL of the Apps Script backend in `server/`.
  static String get apiUrl => dotenv.env['API_URL'] ?? '';
}
