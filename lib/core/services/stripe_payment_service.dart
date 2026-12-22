import 'package:car_ads/core/services/backend_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import '../app_logger.dart';

enum PaymentSheetResult { completed, canceled, failed }

class StripePaymentService {
  StripePaymentService._internal();
  static final StripePaymentService _instance =
      StripePaymentService._internal();
  factory StripePaymentService() => _instance;

  final BackendClient _backend = BackendClient();

  /// Opens the Payment Sheet for an existing order. The backend computes the
  /// amount. The result is not proof of payment: call [confirmPayment].
  Future<PaymentSheetResult> payForOrder(
    String orderId, {
    required String merchantName,
  }) async {
    try {
      final payment = await _backend.call('createPayment', {
        'orderId': orderId,
      });

      await Stripe.instance.initPaymentSheet(
        paymentSheetParameters: SetupPaymentSheetParameters(
          paymentIntentClientSecret: payment['client_secret'] as String,
          merchantDisplayName: merchantName,
          style: ThemeMode.light,
          appearance: const PaymentSheetAppearance(
            colors: PaymentSheetAppearanceColors(primary: Colors.black),
          ),
        ),
      );
      await Stripe.instance.presentPaymentSheet();
      return PaymentSheetResult.completed;
    } on StripeException catch (e) {
      if (e.error.code == FailureCode.Canceled) {
        return PaymentSheetResult.canceled;
      }
      AppLogger.error("Stripe SDK error: ${e.error.localizedMessage}");
      return PaymentSheetResult.failed;
    } catch (e) {
      AppLogger.error("Payment failure", e);
      return PaymentSheetResult.failed;
    }
  }

  /// Asks the backend to verify the payment with Stripe and to forward the
  /// order to the seller. Returns null if no definite answer was received.
  Future<bool?> confirmPayment(String orderId, {int attempts = 3}) async {
    for (var attempt = 1; attempt <= attempts; attempt++) {
      try {
        final result = await _backend.call('confirmPayment', {
          'orderId': orderId,
        });
        return result['paid'] == true;
      } catch (e) {
        AppLogger.error("Payment confirmation attempt $attempt failed", e);
      }
      if (attempt < attempts) {
        await Future<void>.delayed(Duration(seconds: attempt * 2));
      }
    }
    return null;
  }
}
