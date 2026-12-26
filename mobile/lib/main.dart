import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:file_picker/file_picker.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

void main() => runApp(const PixelLab());

String contentType(String path) {
  if (path.endsWith('.js')) return 'text/javascript';
  if (path.endsWith('.css')) return 'text/css';
  if (path.endsWith('.wasm')) return 'application/wasm';
  if (path.endsWith('.json')) return 'application/json';
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.svg')) return 'image/svg+xml';
  return 'text/html';
}

class PixelLab extends StatelessWidget {
  const PixelLab({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'PixelLab',
    theme: ThemeData.dark(useMaterial3: true),
    home: const Studio(),
  );
}

class Studio extends StatefulWidget {
  const Studio({super.key});
  @override
  State<Studio> createState() => _StudioState();
}

class _StudioState extends State<Studio> {
  HttpServer? server;
  WebViewController? controller;
  String? error;

  @override
  void initState() {
    super.initState();
    start();
  }

  Future<void> start() async {
    try {
      final local = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      if (!mounted) { await local.close(force: true); return; }
      server = local;
      local.listen((request) async {
        try {
          final path = request.uri.path == '/' ? '/index.html' : request.uri.path;
          if (path.contains('..') || request.method != 'GET') {
            request.response.statusCode = 403;
          } else {
            final data = await rootBundle.load('assets/web$path');
            request.response.headers.set('Content-Type', contentType(path));
            request.response.add(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes));
          }
        } catch (_) {
          request.response.statusCode = 404;
        } finally {
          await request.response.close();
        }
      });
      final origin = 'http://127.0.0.1:${local.port}';
      final web = WebViewController();
      await web.setJavaScriptMode(JavaScriptMode.unrestricted);
      await web.addJavaScriptChannel('PixelLabExport', onMessageReceived: (message) async {
        try {
          final data = jsonDecode(message.message) as Map<String, dynamic>;
          final bytes = base64Decode(data['base64'] as String);
          await FilePicker.platform.saveFile(
            dialogTitle: 'Export grayscale image',
            fileName: 'grayscale.png',
            type: FileType.custom,
            allowedExtensions: ['png'],
            bytes: bytes,
          );
        } catch (e) {
          if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Export failed: $e')));
        }
      });
      await web.addJavaScriptChannel('PixelLabClipboard', onMessageReceived: (message) {
        Clipboard.setData(ClipboardData(text: message.message));
      });
      await web.setNavigationDelegate(NavigationDelegate(
        onNavigationRequest: (request) => request.url.startsWith('$origin/') ? NavigationDecision.navigate : NavigationDecision.prevent,
        onPageFinished: (_) async {
          await web.runJavaScript(r"""
            if (!window.pixelLabBridge) {
              window.pixelLabBridge = true;
              const click = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() {
                if (this.download && this.href.startsWith('blob:')) {
                  fetch(this.href).then(r => r.blob()).then(blob => {
                    const reader = new FileReader();
                    reader.onload = () => PixelLabExport.postMessage(JSON.stringify({base64: reader.result.split(',')[1]}));
                    reader.readAsDataURL(blob);
                  });
                } else { click.call(this); }
              };
              if (navigator.clipboard) {
                navigator.clipboard.writeText = async text => PixelLabClipboard.postMessage(text);
              }
            }
          """);
        },
      ));
      final platform = web.platform;
      if (platform is AndroidWebViewController) {
        await platform.setOnShowFileSelector((params) async {
          final result = await FilePicker.platform.pickFiles(type: FileType.image);
          final path = result?.files.single.path;
          return path == null ? <String>[] : [Uri.file(path).toString()];
        });
      }
      await web.loadRequest(Uri.parse('$origin/'));
      if (mounted) setState(() => controller = web);
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  @override
  void dispose() {
    server?.close(force: true);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(child: error != null ? Center(child: Text(error!)) :
      controller == null ? const Center(child: CircularProgressIndicator()) :
      WebViewWidget(controller: controller!)),
  );
}
