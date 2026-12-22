import 'package:cloud_firestore/cloud_firestore.dart';
import '../../model/history_order.dart';

class HistoryService {
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  Stream<List<HistoryOrder>> getOrderHistory(String userId) {
    return _firestore
        .collection('checkout')
        .where('userId', isEqualTo: userId)
        .orderBy('created_at', descending: true)
        .snapshots()
        .map((snapshot) {
      return snapshot.docs
          .where((doc) => doc.data()['hiddenForCustomer'] != true)
          // Older orders have no payment_status.
          .where((doc) => (doc.data()['payment_status'] ?? 'paid') == 'paid')
          .map((doc) => HistoryOrder.fromFirestore(doc))
          .toList();
    });
  }

  /// Hides the orders from the customer's history. The documents stay, because
  /// they are also the seller's request and revenue record.
  Future<void> clearHistory(String userId) async {
    final snapshot = await _firestore
        .collection('checkout')
        .where('userId', isEqualTo: userId)
        .get();
    for (final doc in snapshot.docs) {
      if (doc.data()['hiddenForCustomer'] == true) continue;
      await doc.reference.update({'hiddenForCustomer': true});
    }
  }
}