import '../models/geo_point.dart';

/// Google encoded polyline, precision 5. Same encoding `drive_route_chunks` stores.
String encodePolyline(List<GeoPoint> points) {
  final out = StringBuffer();
  var lastLat = 0;
  var lastLng = 0;
  for (final point in points) {
    final lat = (point.lat * 1e5).round();
    final lng = (point.lng * 1e5).round();
    out.write(_encodeSigned(lat - lastLat));
    out.write(_encodeSigned(lng - lastLng));
    lastLat = lat;
    lastLng = lng;
  }
  return out.toString();
}

String _encodeSigned(int value) {
  var v = value < 0 ? ~(value << 1) : (value << 1);
  final out = StringBuffer();
  while (v >= 0x20) {
    out.writeCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  out.writeCharCode(v + 63);
  return out.toString();
}
