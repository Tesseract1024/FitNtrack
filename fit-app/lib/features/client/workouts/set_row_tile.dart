import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../data/client_logic.dart';
import 'workout_controller.dart';

/// One set: big weight and reps fields plus a large check button.
class SetRowTile extends StatefulWidget {
  const SetRowTile({
    super.key,
    required this.row,
    required this.exerciseName,
    required this.previousText,
    required this.onWeight,
    required this.onReps,
    required this.onRpe,
    required this.onToggle,
    this.onToggleWarmup,
  });

  final SetRow row;
  final String exerciseName;
  final String? previousText;
  final ValueChanged<double?> onWeight;
  final ValueChanged<int?> onReps;
  final ValueChanged<double?> onRpe;
  final VoidCallback onToggle;
  final VoidCallback? onToggleWarmup;

  @override
  State<SetRowTile> createState() => _SetRowTileState();
}

class _SetRowTileState extends State<SetRowTile> {
  late final TextEditingController _w =
      TextEditingController(text: formatKg(widget.row.weightKg));
  late final TextEditingController _r =
      TextEditingController(text: widget.row.reps?.toString() ?? '');
  final _wf = FocusNode();
  final _rf = FocusNode();

  @override
  void didUpdateWidget(covariant SetRowTile old) {
    super.didUpdateWidget(old);
    // Keep fields in step with state changes that did not come from typing.
    if (!_wf.hasFocus && _w.text != formatKg(widget.row.weightKg))
      _w.text = formatKg(widget.row.weightKg);
    final rt = widget.row.reps?.toString() ?? '';
    if (!_rf.hasFocus && _r.text != rt) _r.text = rt;
  }

  @override
  void dispose() {
    _w.dispose();
    _r.dispose();
    _wf.dispose();
    _rf.dispose();
    super.dispose();
  }

  Future<void> _pickRpe() async {
    final picked = await showModalBottomSheet<double>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('How hard was it?', style: AppText.title),
                const SizedBox(height: 4),
                Text('RPE: 10 means you could not do another rep.',
                    style: AppText.caption.copyWith(color: ctx.palette.muted)),
                const SizedBox(height: 16),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final v in [6.0, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0])
                    ChoiceChip(
                      label: Text(v == v.roundToDouble()
                          ? v.toStringAsFixed(0)
                          : v.toString()),
                      selected: widget.row.rpe == v,
                      onSelected: (_) => Navigator.pop(ctx, v),
                    ),
                  ActionChip(
                      label: const Text('Clear'),
                      onPressed: () => Navigator.pop(ctx, -1)),
                ]),
              ]),
        ),
      ),
    );
    if (picked == null) return;
    widget.onRpe(picked < 0 ? null : picked);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final row = widget.row;
    final done = row.done;

    InputDecoration deco(String hint) => InputDecoration(
          hintText: hint,
          isDense: true,
          contentPadding:
              const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
          fillColor: done ? p.good.withValues(alpha: 0.08) : p.surface,
        );

    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              SizedBox(
                width: 30,
                child: Text('${row.setNumber}',
                    textAlign: TextAlign.center,
                    style: AppText.numberSmall
                        .copyWith(fontSize: 22, color: p.muted)),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Semantics(
                  label:
                      '${widget.exerciseName} set ${row.setNumber} weight in kilograms',
                  child: TextField(
                    controller: _w,
                    focusNode: _wf,
                    textAlign: TextAlign.center,
                    style: AppText.numberSmall,
                    keyboardType:
                        const TextInputType.numberWithOptions(decimal: true),
                    inputFormatters: [
                      FilteringTextInputFormatter.allow(
                          RegExp(r'^\d{0,4}([.,]\d{0,2})?'))
                    ],
                    decoration: deco('kg'),
                    onChanged: (t) => widget
                        .onWeight(double.tryParse(t.replaceAll(',', '.'))),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                child:
                    Text('×', style: AppText.subtitle.copyWith(color: p.muted)),
              ),
              Expanded(
                child: Semantics(
                  label: '${widget.exerciseName} set ${row.setNumber} reps',
                  child: TextField(
                    controller: _r,
                    focusNode: _rf,
                    textAlign: TextAlign.center,
                    style: AppText.numberSmall,
                    keyboardType: TextInputType.number,
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                      LengthLimitingTextInputFormatter(3)
                    ],
                    decoration: deco('reps'),
                    onChanged: (t) => widget.onReps(int.tryParse(t)),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Semantics(
                button: true,
                label: done
                    ? 'Set ${row.setNumber} done. Tap to undo'
                    : 'Mark set ${row.setNumber} done',
                child: GestureDetector(
                  onTap: () {
                    FocusScope.of(context).unfocus();
                    widget.onToggle();
                  },
                  child: AnimatedContainer(
                    duration: reduceMotion(context)
                        ? Duration.zero
                        : const Duration(milliseconds: 180),
                    curve: Curves.easeOutBack,
                    width: 52,
                    height: 52,
                    decoration: BoxDecoration(
                      color: done ? p.good : Colors.transparent,
                      borderRadius: BorderRadius.circular(26),
                      border:
                          Border.all(color: done ? p.good : p.line, width: 2),
                    ),
                    child: AnimatedScale(
                      scale: done ? 1 : 0.7,
                      duration: reduceMotion(context)
                          ? Duration.zero
                          : const Duration(milliseconds: 180),
                      child: Icon(Icons.check_rounded,
                          size: 28, color: done ? AppColors.white : p.muted),
                    ),
                  ),
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(left: 36, top: 2),
            child: Row(
              children: [
                if (widget.previousText != null)
                  Expanded(
                    child: Text('Last time: ${widget.previousText}',
                        style: AppText.caption.copyWith(color: p.muted)),
                  )
                else
                  const Spacer(),
                if (widget.onToggleWarmup != null)
                  TextButton(
                    onPressed: widget.onToggleWarmup,
                    style: TextButton.styleFrom(
                      minimumSize: const Size(44, 36),
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      foregroundColor: row.isWarmup ? p.dueText : p.muted,
                    ),
                    child: Text(row.isWarmup ? 'Warmup' : 'W'),
                  ),
                TextButton(
                  onPressed: _pickRpe,
                  style: TextButton.styleFrom(
                      minimumSize: const Size(48, 36),
                      padding: const EdgeInsets.symmetric(horizontal: 8)),
                  child: Text(row.rpe == null
                      ? 'RPE'
                      : 'RPE ${row.rpe == row.rpe!.roundToDouble() ? row.rpe!.toStringAsFixed(0) : row.rpe}'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
