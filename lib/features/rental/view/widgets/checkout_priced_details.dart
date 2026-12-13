import 'package:car_ads/core/extension/app_sizes.dart';
import 'package:car_ads/core/extension/text_style_extension.dart';
import 'package:car_ads/core/utils/price_utils.dart';
import 'package:flutter/material.dart';

class CheckoutPriceDetails extends StatelessWidget {
  final int carPrice;
  final int shippingCost;
  final int taxCost;
  final int totalPayment;

  const CheckoutPriceDetails({
    super.key,
    required this.carPrice,
    required this.shippingCost,
    required this.taxCost,
    required this.totalPayment,
  });

  Widget _buildPriceRow(
    BuildContext context,
    String label,
    int amount, {
    bool isTotal = false,
  }) {
    final color = isTotal ? null : Colors.grey;
    return ListTile(
      title: Text(label, style: context.bodyRegular),
      trailing: Text(
        formatAed(context, amount),
        style: context.bodyBold.copyWith(color: color),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(context.loc.priceDetailsTitle, style: context.bodyBold),
        context.addVerticalSpace(8),
        Card(
          elevation: 2,
          child: Column(
            children: [
              _buildPriceRow(context, context.loc.amountLabel, carPrice),
              _buildPriceRow(context, context.loc.shippingLabel, shippingCost),
              _buildPriceRow(context, context.loc.taxLabel, taxCost),
              const Divider(color: Colors.grey).padSymmetric(20),
              _buildPriceRow(
                context,
                context.loc.totalPaymentLabel,
                totalPayment,
                isTotal: true,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
