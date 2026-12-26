import 'package:flutter_test/flutter_test.dart';
import 'package:pixellab_mobile/main.dart';
void main() {
  test('serves executable web assets with correct MIME types', () {
    expect(contentType('/assets/main.js'), 'text/javascript');
    expect(contentType('/assets/main.css'), 'text/css');
    expect(contentType('/assets/model.wasm'), 'application/wasm');
    expect(contentType('/index.html'), 'text/html');
  });
}
