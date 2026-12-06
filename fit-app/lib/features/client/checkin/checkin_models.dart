import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';

enum QuestionType { number, text, scale, boolean, singleChoice, photo }

QuestionType _type(String? s) => switch (s) {
      'NUMBER' => QuestionType.number,
      'SCALE' => QuestionType.scale,
      'BOOLEAN' => QuestionType.boolean,
      'SINGLE_CHOICE' => QuestionType.singleChoice,
      'PHOTO' => QuestionType.photo,
      _ => QuestionType.text,
    };

class CheckinQuestion {
  const CheckinQuestion({
    required this.id,
    required this.label,
    required this.type,
    this.helpText,
    this.options = const [],
    this.unit,
    this.isRequired = true,
  });
  final String id, label;
  final QuestionType type;
  final String? helpText, unit;
  final List<String> options;
  final bool isRequired;

  factory CheckinQuestion.fromJson(Map<String, dynamic> j) => CheckinQuestion(
        id: j['id'] as String,
        label: js(j['label']) ?? '',
        type: _type(js(j['type'])),
        helpText: js(j['helpText']),
        options: (j['options'] is List)
            ? (j['options'] as List).whereType<String>().toList()
            : const [],
        unit: js(j['unit']),
        isRequired: jb(j['isRequired'], or: true),
      );
}

class CheckinAnswer {
  const CheckinAnswer(
      {required this.questionId, this.number, this.text, this.boolean});
  final String questionId;
  final double? number;
  final String? text;
  final bool? boolean;

  factory CheckinAnswer.fromJson(Map<String, dynamic> j) => CheckinAnswer(
        questionId:
            (js(j['questionId']) ?? jmap(j['question'])?['id'] ?? '') as String,
        number: jd(j['valueNumber']),
        text: js(j['valueText']),
        boolean: j['valueBool'] is bool ? j['valueBool'] as bool : null,
      );
}

class CheckinSubmission {
  const CheckinSubmission(
      {required this.id,
      this.answers = const [],
      this.clientNotes,
      this.coachReply,
      this.reviewed = false});
  final String id;
  final List<CheckinAnswer> answers;
  final String? clientNotes, coachReply;
  final bool reviewed;

  factory CheckinSubmission.fromJson(Map<String, dynamic> j) =>
      CheckinSubmission(
        id: js(j['id']) ?? '',
        answers: jlist(j['answers']).map(CheckinAnswer.fromJson).toList(),
        clientNotes: js(j['clientNotes']),
        coachReply: js(j['coachReply']),
        reviewed: j['reviewedAt'] != null,
      );
}

class DueCheckin {
  const DueCheckin({
    required this.templateId,
    required this.name,
    required this.frequency,
    required this.forDate,
    required this.questions,
    this.description,
    this.dueWeekday,
    this.dueDayOfMonth,
    this.submission,
  });
  final String templateId, name, frequency;
  final String? description;
  final int? dueWeekday;
  final int? dueDayOfMonth;
  final DateTime forDate;
  final List<CheckinQuestion> questions;
  final CheckinSubmission? submission;

  bool get done => submission != null;
  bool get isWeekly => frequency == 'WEEKLY';

  factory DueCheckin.fromJson(Map<String, dynamic> j) {
    final t = jmap(j['template']) ?? const {};
    final sub = jmap(j['submission']);
    return DueCheckin(
      templateId: js(t['id']) ?? '',
      name: js(t['name']) ?? 'Check-in',
      frequency: js(t['frequency']) ?? 'MONTHLY',
      description: js(t['description']),
      dueWeekday: ji(t['dueWeekday']),
      dueDayOfMonth: ji(t['dueDayOfMonth']),
      forDate:
          parseDateOnly(js(j['forDate']) ?? DateTime.now().toIso8601String()),
      questions: jlist(t['questions'])
          .where((q) => q['isActive'] != false)
          .map(CheckinQuestion.fromJson)
          .where((q) =>
              q.type !=
              QuestionType.photo) // photo uploads need storage; skipped for now
          .toList(),
      submission: sub == null ? null : CheckinSubmission.fromJson(sub),
    );
  }
}
