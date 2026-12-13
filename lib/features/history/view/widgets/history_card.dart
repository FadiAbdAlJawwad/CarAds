import 'package:car_ads/common/car_image_extractor.dart';
import 'package:car_ads/core/constant/color_manager.dart';
import 'package:car_ads/core/extension/app_sizes.dart';
import 'package:car_ads/core/extension/text_style_extension.dart';
import 'package:car_ads/core/routes/app_router.dart';
import 'package:car_ads/core/routes/screen_name.dart';
import 'package:car_ads/core/utils/display_labels.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../model/history_order.dart';

class HistoryCard extends StatelessWidget {
  final HistoryOrder order;

  const HistoryCard({super.key, required this.order});

  @override
  Widget build(BuildContext context) {
    final String statusText = localizedRequestStatus(context, order.status);
    Color statusColor;

    switch (order.status.toLowerCase().trim()) {
      case 'pending':
        statusColor = ColorManager.alertColor;
        break;
      case 'accepted':
      case 'approved':
      case 'active':
        statusColor = ColorManager.successColor;
        break;
      case 'rejected':
        statusColor = ColorManager.warningColor;
        break;
      case 'complete':
      case 'completed':
      case 'ended':
        statusColor = Colors.black;
        break;
      default:
        statusColor = Colors.grey;
    }

    return InkWell(
      onTap: () {
        AppRouter.goTo(
          screenName: ScreenName.confirmRentScreen,
          arguments: {'orderId': order.id, 'isViewMode': true},
        );
      },
      child: Card(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(
                order.getLocalizedCarName(context),
                style: context.titleBold18,
              ),
              trailing: SizedBox(
                width: 100,
                height: 100,
                child: CarImageExtractor.buildImage(
                  order.imageUrl,
                  height: 100,
                ),
              ),
            ),
            Row(
              children: [
                Text(
                  context.loc.orderDateLabel,
                  style: context.bodyRegular.copyWith(color: Colors.grey),
                ),
                Text(
                  DateFormat(' d, MMM, yyyy').format(order.rentalStart),
                  style: context.bodyRegular,
                ),
              ],
            ),
            Row(
              children: [
                Text(
                  context.loc.statusLabel,
                  style: context.bodyRegular.copyWith(color: Colors.grey),
                ),
                Text(
                  ' $statusText',
                  style: context.bodyBold.copyWith(color: statusColor),
                ),
              ],
            ),
          ],
        ).pad(16),
      ),
    );
  }
}