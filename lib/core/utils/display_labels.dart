import 'package:flutter/material.dart';
import '../extension/app_sizes.dart';

/// Returns a localized display string for [gearType].
/// Matches case-insensitively. Unknown or null value returns [context.loc.notAvailable].
String localizedGearType(BuildContext context, String? gearType) {
  if (gearType == null || gearType.trim().isEmpty) {
    return context.loc.notAvailable;
  }
  switch (gearType.trim().toLowerCase()) {
    case 'automatic':
    case 'auto':
      return context.loc.gearAutomatic;
    case 'manual':
      return context.loc.gearManual;
    default:
      return context.loc.notAvailable;
  }
}

/// Returns a localized display string for [fuel].
/// Matches words (e.g. Petrol, Diesel, Electric, Hybrid) case-insensitively.
/// Numbers or non-word values are returned as-is.
/// Null or empty returns [context.loc.notAvailable].
String localizedFuel(BuildContext context, String? fuel) {
  if (fuel == null || fuel.trim().isEmpty) {
    return context.loc.notAvailable;
  }
  final trimmed = fuel.trim();
  switch (trimmed.toLowerCase()) {
    case 'petrol':
    case 'gasoline':
      return context.loc.fuelPetrol;
    case 'diesel':
      return context.loc.fuelDiesel;
    case 'electric':
      return context.loc.fuelElectric;
    case 'hybrid':
      return context.loc.fuelHybrid;
    default:
      return trimmed;
  }
}

/// Returns a localized display string for request or order [status].
/// Matches case-insensitively. Reuses existing ARB keys for status.
/// Unknown value returns [context.loc.notAvailable].
String localizedRequestStatus(BuildContext context, String status) {
  if (status.trim().isEmpty) {
    return context.loc.notAvailable;
  }
  switch (status.trim().toLowerCase()) {
    case 'pending':
      return context.loc.statusPending;
    case 'accepted':
    case 'approved':
    case 'active':
    case 'confirmed':
      return context.loc.statusActive;
    case 'rejected':
      return context.loc.statusCanceled;
    case 'canceled':
    case 'cancelled':
      return context.loc.statusCanceled;
    case 'complete':
    case 'completed':
    case 'ended':
      return context.loc.statusEnded;
    default:
      return context.loc.notAvailable;
  }
}
