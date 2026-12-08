import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

import '../theme/app_colors.dart';
import '../theme/app_theme.dart';

/// The YouTube video id from a stored id or any YouTube link, or null.
String? youtubeId({String? id, String? url}) {
  if (id != null && id.trim().isNotEmpty) return id.trim();
  if (url == null || url.trim().isEmpty) return null;
  final trimmed = url.trim();
  final parsed = YoutubePlayerController.convertUrlToId(trimmed);
  if (parsed != null && parsed.isNotEmpty) return parsed;
  final shorts = RegExp(r'youtube\.com/shorts/([A-Za-z0-9_-]{6,})')
      .firstMatch(trimmed);
  return shorts?.group(1);
}

/// Opens the exercise demo inside the app. Nothing here ever opens the
/// YouTube app or a browser.
Future<void> playDemo(BuildContext context,
    {required String title, String? videoId, String? url}) {
  return Navigator.of(context).push(MaterialPageRoute<void>(
    builder: (_) => DemoVideoScreen(
        title: title, videoId: youtubeId(id: videoId, url: url)),
  ));
}

class InlineDemoPlayer extends StatefulWidget {
  const InlineDemoPlayer({
    super.key,
    required this.videoId,
    this.autoPlay = true,
  });

  final String videoId;
  final bool autoPlay;

  @override
  State<InlineDemoPlayer> createState() => _InlineDemoPlayerState();
}

class _InlineDemoPlayerState extends State<InlineDemoPlayer> {
  late final YoutubePlayerController _controller;

  @override
  void initState() {
    super.initState();
    _controller = YoutubePlayerController.fromVideoId(
      videoId: widget.videoId,
      autoPlay: widget.autoPlay,
      params: const YoutubePlayerParams(
        showFullscreenButton: true,
        strictRelatedVideos: true,
        showVideoAnnotations: false,
        privacyEnhancedMode: true,
        enableCaption: false,
        playsInline: true,
      ),
    );
    _controller.webViewController
        .setNavigationDelegate(NavigationDelegate(onNavigationRequest: _stayInApp));
  }

  @override
  void didUpdateWidget(covariant InlineDemoPlayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.videoId != widget.videoId) {
      _controller.loadVideoById(videoId: widget.videoId);
    }
  }

  NavigationDecision _stayInApp(NavigationRequest request) {
    final uri = Uri.tryParse(request.url);
    if (uri == null) return NavigationDecision.prevent;
    if (uri.scheme == 'about' || uri.scheme == 'data' || uri.scheme == 'blob') {
      return NavigationDecision.navigate;
    }
    if (uri.scheme != 'https' && uri.scheme != 'http') {
      return NavigationDecision.prevent;
    }
    final host = uri.host.toLowerCase();
    final leavesForYoutube = host == 'youtu.be' ||
        (host.endsWith('youtube.com') && !uri.path.startsWith('/embed'));
    if (leavesForYoutube) return NavigationDecision.prevent;
    if (request.isMainFrame && !host.endsWith('youtube-nocookie.com')) {
      return NavigationDecision.prevent;
    }
    return NavigationDecision.navigate;
  }

  @override
  void dispose() {
    _controller.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return YoutubePlayer(
      controller: _controller,
      backgroundColor: Colors.black,
    );
  }
}

class DemoVideoScreen extends StatefulWidget {
  const DemoVideoScreen(
      {super.key, required this.title, required this.videoId});
  final String title;
  final String? videoId;

  @override
  State<DemoVideoScreen> createState() => _DemoVideoScreenState();
}

class _DemoVideoScreenState extends State<DemoVideoScreen> {
  YoutubePlayerController? _controller;

  @override
  void initState() {
    super.initState();
    final id = widget.videoId;
    if (id == null) return;
    final c = YoutubePlayerController.fromVideoId(
      videoId: id,
      autoPlay: true,
      params: const YoutubePlayerParams(
        showFullscreenButton: true,
        strictRelatedVideos: true, // "more videos" only from the same channel
        showVideoAnnotations: false,
        privacyEnhancedMode: true, // youtube-nocookie.com
        enableCaption: false,
        playsInline: true,
      ),
    );
    // Keep the viewer in the app: links on the player (title, YouTube logo,
    // "Watch on YouTube", channel, share) are blocked instead of opening YouTube.
    c.webViewController.setNavigationDelegate(
        NavigationDelegate(onNavigationRequest: _stayInApp));
    _controller = c;
  }

  NavigationDecision _stayInApp(NavigationRequest request) {
    final uri = Uri.tryParse(request.url);
    if (uri == null) return NavigationDecision.prevent;
    if (uri.scheme == 'about' || uri.scheme == 'data' || uri.scheme == 'blob')
      return NavigationDecision.navigate;
    if (uri.scheme != 'https' && uri.scheme != 'http')
      return NavigationDecision.prevent; // intent://, vnd.youtube://
    final host = uri.host.toLowerCase();
    final leavesForYoutube = host == 'youtu.be' ||
        (host.endsWith('youtube.com') && !uri.path.startsWith('/embed'));
    if (leavesForYoutube) return NavigationDecision.prevent;
    // The page itself may only ever be the player page.
    if (request.isMainFrame && !host.endsWith('youtube-nocookie.com'))
      return NavigationDecision.prevent;
    return NavigationDecision.navigate;
  }

  @override
  void dispose() {
    _controller?.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final c = _controller;
    if (c == null) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.videocam_off_outlined, size: 40, color: p.muted),
              const SizedBox(height: 12),
              Text(
                  "This demo link can't be played in the app. Ask your coach to check it.",
                  textAlign: TextAlign.center,
                  style: AppText.body),
            ]),
          ),
        ),
      );
    }
    // The player handles full screen itself (fullscreen button, or turn the phone).
    return Scaffold(
      appBar: AppBar(
          title:
              Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis)),
      body: ListView(children: [
        YoutubePlayer(controller: c, backgroundColor: Colors.black),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(widget.title, style: AppText.title),
            const SizedBox(height: 6),
            Text(
                'Tap the full-screen button or turn your phone sideways to watch full screen.',
                style: AppText.caption.copyWith(color: p.muted, fontSize: 14)),
          ]),
        ),
      ]),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
