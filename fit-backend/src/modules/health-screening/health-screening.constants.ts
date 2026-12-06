export const CURRENT_SCREENING_FORM_VERSION = '1.0';

export const HEALTH_SCREENING_FORM_DEFINITION = {
  version: CURRENT_SCREENING_FORM_VERSION,
  title: 'Health & Fitness Check',
  introduction:
    "Before starting your fitness journey, we'd like to know a little about your health. This helps your coach guide you better.",
  healthQuestions: [
    { key: 'q1HeartProblems', number: 1, question: 'Do you have any heart problems?', required: true },
    { key: 'q2ChestPain', number: 2, question: 'Do you feel chest pain during exercise?', required: true },
    { key: 'q3DizzinessFainting', number: 3, question: 'Do you experience dizziness or fainting?', required: true },
    { key: 'q4JointMuscleBack', number: 4, question: 'Do you have any joint, muscle, or back problems?', required: true },
    { key: 'q5HealthCondition', number: 5, question: 'Do you have any health condition that affects exercise?', required: true },
    { key: 'q6Medication', number: 6, question: 'Do you take medication that affects exercise?', required: true },
    { key: 'q7RecentSurgeryInjury', number: 7, question: 'Have you had any recent surgery or injury?', required: true },
  ],
  additionalQuestions: [
    {
      key: 'currentInjuriesDiscomfort',
      number: 8,
      question: 'Do you have any current injuries or discomfort?',
      required: false,
      multiline: false,
    },
    {
      key: 'additionalNotes',
      number: 9,
      question: 'Is there anything else your coach should know?',
      required: false,
      multiline: true,
    },
  ],
  exerciseSafety: {
    title: 'A Little Reminder',
    intro: 'Exercise is great for your health, but injuries can sometimes happen.',
    bullets: [
      "Follow your coach's instructions.",
      'Listen to your body.',
      "Let your coach know if something doesn't feel right.",
      'Stop exercising if you experience unusual pain, dizziness, or chest discomfort.',
      'Seek medical advice when needed.',
    ],
  },
  coachResponsibility: {
    title: "Your Coach's Role",
    paragraphs: [
      'Your coach is here to guide you with workouts and fitness support.',
      'Your coach is not a substitute for a doctor or medical professional. Exercise can sometimes cause injuries, and your coach cannot guarantee that every workout will be injury-free.',
      'Please share your health concerns honestly and follow the exercise instructions provided.',
      'Nothing in this agreement removes any legal responsibility that cannot lawfully be excluded.',
    ],
  },
  agreement: {
    title: 'Before You Continue',
    checkboxes: [
      { key: 'confirmHonestAnswers', label: 'I have answered all questions honestly.' },
      { key: 'confirmInjuryRisk', label: 'I understand that exercise can sometimes cause injuries.' },
      { key: 'confirmInformCoach', label: 'I will inform my coach about any health concerns or discomfort.' },
    ],
    agreeLabel: 'I Agree and Continue',
    declineLabel: "I Don't Agree",
    declinedMessage:
      "No problem. Please contact your coach if you'd like to discuss this before continuing.",
  },
} as const;
