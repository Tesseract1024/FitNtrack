import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';
import '../../auth/session_controller.dart';
import 'checkin_models.dart';

final dueCheckinsProvider =
    FutureProvider.autoDispose<List<DueCheckin>>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/checkins/due');
  return jlist(r.data).map(DueCheckin.fromJson).toList();
});

Future<void> submitCheckin(
  WidgetRef ref, {
  required DueCheckin due,
  required Map<String, Object> values,
  String? notes,
}) async {
  final answers = <Map<String, Object>>[];
  for (final q in due.questions) {
    final v = values[q.id];
    if (v == null) continue;
    answers.add({
      'questionId': q.id,
      switch (q.type) {
        QuestionType.number || QuestionType.scale => 'valueNumber',
        QuestionType.boolean => 'valueBool',
        _ => 'valueText',
      }: v,
    });
  }
  await ref.read(apiProvider).post('/me/checkins', body: {
    'templateId': due.templateId,
    'forDate': formatApiDate(due.forDate),
    'answers': answers,
    if (notes != null && notes.trim().isNotEmpty) 'clientNotes': notes.trim(),
  });
  ref.invalidate(dueCheckinsProvider);
}
