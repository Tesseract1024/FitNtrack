import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pdfrx/pdfrx.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../features/auth/session_controller.dart';
import '../api/api_exception.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';
import '../utils/json.dart';
import 'common.dart';

/// Opens an exercise's workout guide: PDFs inside the app, spreadsheets in the
/// phone's own app (Sheets, Excel...). The link is short-lived and fetched fresh.
Future<void> openExerciseFile(BuildContext context, WidgetRef ref,
    {required String exerciseId, required String title}) async {
  final messenger = ScaffoldMessenger.of(context);
  final nav = Navigator.of(context);
  try {
    final r = await ref.read(apiProvider).get('/me/exercises/$exerciseId/file');
    final m = r.map;
    final url = js(m['url']);
    if (url == null)
      throw const ApiException(message: 'The file is not available right now.');
    if (js(m['kind']) == 'pdf') {
      await nav.push(MaterialPageRoute<void>(
          builder: (_) => PdfScreen(url: url, title: js(m['name']) ?? title)));
    } else {
      final ok =
          await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      if (!ok)
        throw const ApiException(
            message:
                'No app on this phone can open spreadsheets. Install Google Sheets or Excel.');
    }
  } catch (e) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
  }
}

/// Full-screen PDF reader (pinch to zoom, scroll through pages).
class PdfScreen extends StatelessWidget {
  const PdfScreen({super.key, required this.url, required this.title});
  final String url, title;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      appBar: AppBar(
          title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis)),
      backgroundColor: p.surfaceHigh,
      body: PdfViewer.uri(
        Uri.parse(url),
        params: PdfViewerParams(
          backgroundColor: p.surfaceHigh,
          loadingBannerBuilder: (context, bytesDownloaded, totalBytes) =>
              Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              CircularProgressIndicator(
                  value: totalBytes != null && totalBytes > 0
                      ? bytesDownloaded / totalBytes
                      : null),
              const SizedBox(height: 12),
              Text('Opening the guide…',
                  style: AppText.body.copyWith(color: p.muted)),
            ]),
          ),
          errorBannerBuilder: (context, error, stackTrace, documentRef) =>
              Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                  "Couldn't open this PDF. Check your connection and try again.",
                  textAlign: TextAlign.center,
                  style: AppText.body.copyWith(color: p.muted)),
            ),
          ),
        ),
      ),
    );
  }
}

/// A row that announces the guide and opens it. Used on the exercise screen.
class ExerciseFileCard extends ConsumerWidget {
  const ExerciseFileCard(
      {super.key,
      required this.exerciseId,
      required this.name,
      required this.mimeType,
      required this.exerciseName});
  final String exerciseId, name, exerciseName;
  final String? mimeType;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final pdf = mimeType == null || mimeType == 'application/pdf';
    return AppCard(
      onTap: () => openExerciseFile(context, ref,
          exerciseId: exerciseId, title: exerciseName),
      child: Row(children: [
        IconTile(
            icon:
                pdf ? Icons.picture_as_pdf_rounded : Icons.table_chart_rounded,
            color: pdf ? p.bad : p.good,
            size: 46),
        const SizedBox(width: 14),
        Expanded(
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Workout guide', style: AppText.bodyStrong),
            const SizedBox(height: 2),
            Text(name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style:
                    AppText.caption.copyWith(color: p.muted, fontSize: 13.5)),
          ]),
        ),
        Text(pdf ? 'Open' : 'Download',
            style: AppText.label.copyWith(color: p.action)),
      ]),
    );
  }
}
