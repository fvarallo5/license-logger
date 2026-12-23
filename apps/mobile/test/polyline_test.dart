import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/models/geo_point.dart';
import 'package:license_logger/services/polyline.dart';

void main() {
  test('encodes the Google precision-5 sample', () {
    final line = encodePolyline(const [
      GeoPoint(38.5, -120.2),
      GeoPoint(40.7, -120.95),
      GeoPoint(43.252, -126.453),
    ]);
    expect(line, '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  });
}
