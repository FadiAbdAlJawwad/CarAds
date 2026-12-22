import 'package:car_ads/core/services/backend_client.dart';
import '../app_logger.dart';

class FcmSenderService {
  FcmSenderService._internal();
  static final FcmSenderService _instance = FcmSenderService._internal();
  factory FcmSenderService() => _instance;

  final BackendClient _backend = BackendClient();

  /// Asks the backend to push to [userId]. The backend looks up the device
  /// token and checks that the sender shares the order in [extraData].
  Future<void> sendNotificationToUser({
    required String userId,
    required String title,
    required String body,
    Map<String, dynamic>? extraData,
  }) async {
    try {
      final result = await _backend.call('notify', {
        'userId': userId,
        'title': title,
        'body': body,
        'bookingId': ?extraData?['bookingId'],
        'type': ?extraData?['type'],
      });
      if (result['sent'] != true) {
        AppLogger.warning("Push skipped: user $userId has no reachable device.");
      }
    } catch (e) {
      AppLogger.error("Push relay failure", e);
    }
  }
}
