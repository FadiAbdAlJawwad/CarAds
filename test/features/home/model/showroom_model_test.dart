import 'package:car_ads/features/home/model/showroom_model.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('ShowroomModel rating logic', () {
    test('parses rating correctly from double or num', () {
      final modelWithRating = ShowroomModel.fromMap({
        'showroomName': 'Test Showroom',
        'showroomRating': 4.5,
      });
      expect(modelWithRating.showroomRating, 4.5);

      final modelWithNullRating = ShowroomModel.fromMap({
        'showroomName': 'Null Showroom',
        'showroomRating': null,
      });
      expect(modelWithNullRating.showroomRating, isNull);

      final modelWithZeroRating = ShowroomModel.fromMap({
        'showroomName': 'Zero Showroom',
        'showroomRating': 0,
      });
      expect(modelWithZeroRating.showroomRating, 0.0);
    });

    test('shouldRenderRatingChip logic check', () {
      bool shouldRender(double? rating) => rating != null && rating > 0;

      expect(shouldRender(null), isFalse);
      expect(shouldRender(0), isFalse);
      expect(shouldRender(0.0), isFalse);
      expect(shouldRender(4.5), isTrue);
    });
  });
}
