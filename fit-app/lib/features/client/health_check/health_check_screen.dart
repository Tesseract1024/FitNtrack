import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import 'health_check_models.dart';

const _healthQuestions = [
  (key: 'q1HeartProblems', label: 'Do you have any heart problems?'),
  (key: 'q2ChestPain', label: 'Do you feel chest pain during exercise?'),
  (key: 'q3DizzinessFainting', label: 'Do you experience dizziness or fainting?'),
  (key: 'q4JointMuscleBack', label: 'Do you have any joint, muscle, or back problems?'),
  (key: 'q5HealthCondition', label: 'Do you have any health condition that affects exercise?'),
  (key: 'q6Medication', label: 'Do you take medication that affects exercise?'),
  (key: 'q7RecentSurgeryInjury', label: 'Have you had any recent surgery or injury?'),
];

class HealthCheckScreen extends ConsumerStatefulWidget {
  const HealthCheckScreen({super.key});

  @override
  ConsumerState<HealthCheckScreen> createState() => _HealthCheckScreenState();
}

class _HealthCheckScreenState extends ConsumerState<HealthCheckScreen> {
  int _step = 1;
  bool _retake = false;
  bool _loadingStatus = true;
  bool _submitting = false;
  String? _loadError;
  String? _submitError;
  ScreeningStatusInfo? _status;

  final Map<String, bool?> _answers = {
    for (final q in _healthQuestions) q.key: null,
  };
  final _injuries = TextEditingController();
  final _notes = TextEditingController();
  bool _c1 = false;
  bool _c2 = false;
  bool _c3 = false;

  @override
  void initState() {
    super.initState();
    _loadStatus();
  }

  @override
  void dispose() {
    _injuries.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _loadStatus() async {
    setState(() {
      _loadingStatus = true;
      _loadError = null;
    });
    try {
      final raw = await ref
          .read(apiProvider)
          .get('/me/health-screening/status');
      final info = ScreeningStatusInfo.fromJson(raw.map);
      if (!mounted) return;
      setState(() {
        _status = info;
        _loadingStatus = false;
      });
      if (info.canAccessDashboard) {
        await ref.read(sessionProvider.notifier).setScreeningCleared(true);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadingStatus = false;
        _loadError = ApiException.wrap(e).message;
      });
    }
  }

  Future<void> _submit(bool agreed) async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _submitError = null;
    });
    try {
      final res = await ref
          .read(apiProvider)
          .post('/me/health-screening', body: {
        'q1HeartProblems': _answers['q1HeartProblems'] ?? false,
        'q2ChestPain': _answers['q2ChestPain'] ?? false,
        'q3DizzinessFainting': _answers['q3DizzinessFainting'] ?? false,
        'q4JointMuscleBack': _answers['q4JointMuscleBack'] ?? false,
        'q5HealthCondition': _answers['q5HealthCondition'] ?? false,
        'q6Medication': _answers['q6Medication'] ?? false,
        'q7RecentSurgeryInjury': _answers['q7RecentSurgeryInjury'] ?? false,
        if (_injuries.text.trim().isNotEmpty)
          'currentInjuriesDiscomfort': _injuries.text.trim(),
        if (_notes.text.trim().isNotEmpty)
          'additionalNotes': _notes.text.trim(),
        'confirmHonestAnswers': _c1,
        'confirmInjuryRisk': _c2,
        'confirmInformCoach': _c3,
        'agreed': agreed,
      });

      final resMap = res.map;
      final cleared = resMap['canAccessDashboard'] == true;
      final nextStatus = (resMap['status'] ?? 'PENDING') as String;
      if (!mounted) return;
      Haptics.success();
      setState(() {
        _submitting = false;
        _retake = false;
        _status = ScreeningStatusInfo(
          required: !cleared,
          canAccessDashboard: cleared,
          status: nextStatus,
          formVersion: _status?.formVersion ?? '1.0',
        );
      });
      await ref.read(sessionProvider.notifier).setScreeningCleared(cleared);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _submitError = ApiException.wrap(e).message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Health & Fitness Check'),
        actions: [
          TextButton(
            onPressed: () => ref.read(sessionProvider.notifier).signOut(),
            child: const Text('Sign Out'),
          ),
        ],
      ),
      body: SafeArea(
        child: _loadingStatus
            ? const Center(child: CircularProgressIndicator())
            : _loadError != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(_loadError!,
                              textAlign: TextAlign.center,
                              style: AppText.body),
                          const SizedBox(height: 16),
                          FilledButton(
                              onPressed: _loadStatus,
                              child: const Text('Retry')),
                        ],
                      ),
                    ),
                  )
                : _buildBody(p),
      ),
    );
  }

  Widget _buildBody(AppPalette p) {
    final s = _status;
    if (!_retake &&
        s != null &&
        !s.canAccessDashboard &&
        s.status != 'PENDING') {
      final isDeclined = s.status == 'DECLINED';
      final isMedical = s.status == 'AWAITING_MEDICAL_CLEARANCE';
      final message = isDeclined
          ? "No problem. Please contact your coach if you'd like to discuss this before continuing."
          : isMedical
              ? 'Your coach has requested medical clearance before starting your workouts. Once cleared by your doctor and coach, tap Check Status below.'
              : 'Thank you for sharing your health details. Because you answered YES to one or more questions, your coach will review your form and follow up with you before unlocking your workouts.';

      return SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                isDeclined
                    ? 'Agreement Declined'
                    : isMedical
                        ? 'Awaiting Medical Clearance'
                        : 'Needs Follow-up',
                style: AppText.label.copyWith(color: p.action),
              ),
              const SizedBox(height: 8),
              Text('Health & Fitness Check', style: AppText.title),
              const SizedBox(height: 12),
              Text(message, style: AppText.body.copyWith(color: p.muted)),
              const SizedBox(height: 20),
              Row(
                children: [
                  Expanded(
                    child: FilledButton(
                      onPressed: _loadStatus,
                      child: const Text('Check Status'),
                    ),
                  ),
                  if (isDeclined) ...[
                    const SizedBox(width: 12),
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => setState(() {
                          _retake = true;
                          _step = 1;
                        }),
                        child: const Text('Review Form'),
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      );
    }

    final allSevenAnswered =
        _healthQuestions.every((q) => _answers[q.key] != null);
    final allChecked = _c1 && _c2 && _c3;

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Step $_step of 3',
                    style: AppText.label.copyWith(color: p.action)),
                const SizedBox(height: 6),
                Text('Health & Fitness Check', style: AppText.title),
                const SizedBox(height: 6),
                Text(
                  "Before starting your fitness journey, we'd like to know a little about your health. This helps your coach guide you better.",
                  style: AppText.body.copyWith(color: p.muted),
                ),
                const SizedBox(height: 14),
                LinearProgressIndicator(
                  value: _step / 3,
                  borderRadius: BorderRadius.circular(8),
                  minHeight: 6,
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          if (_step == 1) ...[
            for (var i = 0; i < _healthQuestions.length; i++) ...[
              _QuestionCard(
                number: i + 1,
                label: _healthQuestions[i].label,
                value: _answers[_healthQuestions[i].key],
                onChanged: (v) =>
                    setState(() => _answers[_healthQuestions[i].key] = v),
              ),
              const SizedBox(height: 10),
            ],
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Additional Information (Optional)',
                      style: AppText.bodyStrong),
                  const SizedBox(height: 12),
                  Text('8. Do you have any current injuries or discomfort?',
                      style: AppText.caption.copyWith(color: p.muted)),
                  const SizedBox(height: 6),
                  TextField(
                    controller: _injuries,
                    maxLength: 1000,
                    decoration: const InputDecoration(
                      hintText: 'e.g. mild knee soreness (optional)',
                      counterText: '',
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text('9. Is there anything else your coach should know?',
                      style: AppText.caption.copyWith(color: p.muted)),
                  const SizedBox(height: 6),
                  TextField(
                    controller: _notes,
                    maxLines: 3,
                    maxLength: 2000,
                    decoration: const InputDecoration(
                      hintText: 'Anything helpful for your coach (optional)',
                      counterText: '',
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: allSevenAnswered
                  ? () => setState(() {
                        _submitError = null;
                        _step = 2;
                      })
                  : null,
              child: const Text('Continue'),
            ),
          ] else if (_step == 2) ...[
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('A Little Reminder', style: AppText.title),
                  const SizedBox(height: 8),
                  Text(
                    'Exercise is great for your health, but injuries can sometimes happen.',
                    style: AppText.body.copyWith(color: p.muted),
                  ),
                  const SizedBox(height: 10),
                  for (final line in const [
                    "Follow your coach's instructions.",
                    'Listen to your body.',
                    "Let your coach know if something doesn't feel right.",
                    'Stop exercising if you experience unusual pain, dizziness, or chest discomfort.',
                    'Seek medical advice when needed.',
                  ])
                    Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('• ', style: AppText.bodyStrong),
                          Expanded(child: Text(line, style: AppText.body)),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text("Your Coach's Role", style: AppText.title),
                  const SizedBox(height: 8),
                  for (final para in const [
                    'Your coach is here to guide you with workouts and fitness support.',
                    'Your coach is not a substitute for a doctor or medical professional. Exercise can sometimes cause injuries, and your coach cannot guarantee that every workout will be injury-free.',
                    'Please share your health concerns honestly and follow the exercise instructions provided.',
                    'Nothing in this agreement removes any legal responsibility that cannot lawfully be excluded.',
                  ])
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(para,
                          style: AppText.body.copyWith(color: p.muted)),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => setState(() => _step = 1),
                    child: const Text('Back'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton(
                    onPressed: () => setState(() => _step = 3),
                    child: const Text('Continue'),
                  ),
                ),
              ],
            ),
          ] else ...[
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Before You Continue', style: AppText.title),
                  const SizedBox(height: 12),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: _c1,
                    onChanged: (v) => setState(() => _c1 = v == true),
                    title: const Text('I have answered all questions honestly.'),
                  ),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: _c2,
                    onChanged: (v) => setState(() => _c2 = v == true),
                    title: const Text(
                        'I understand that exercise can sometimes cause injuries.'),
                  ),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: _c3,
                    onChanged: (v) => setState(() => _c3 = v == true),
                    title: const Text(
                        'I will inform my coach about any health concerns or discomfort.'),
                  ),
                  if (_submitError != null) ...[
                    const SizedBox(height: 8),
                    Text(_submitError!,
                        style: AppText.caption.copyWith(color: p.bad)),
                  ],
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: allChecked && !_submitting
                          ? () => _submit(true)
                          : null,
                      child: Text(
                          _submitting ? 'Submitting...' : 'I Agree and Continue'),
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: _submitting
                              ? null
                              : () => setState(() => _step = 2),
                          child: const Text('Back'),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: OutlinedButton(
                          onPressed:
                              _submitting ? null : () => _submit(false),
                          child: const Text("I Don't Agree"),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _QuestionCard extends StatelessWidget {
  const _QuestionCard({
    required this.number,
    required this.label,
    required this.value,
    required this.onChanged,
  });

  final int number;
  final String label;
  final bool? value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$number. $label *', style: AppText.bodyStrong),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: ChoiceChip(
                  label: const Center(child: Text('YES')),
                  selected: value == true,
                  onSelected: (_) => onChanged(true),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: ChoiceChip(
                  label: const Center(child: Text('NO')),
                  selected: value == false,
                  selectedColor: p.good.withValues(alpha: 0.2),
                  onSelected: (_) => onChanged(false),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
