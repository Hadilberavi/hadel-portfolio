/**
 * The Arabic page (/ar). Written for Arabic readers, not translated word for word.
 * Hadel speaks of herself in the feminine (مهندسة، مطوّرة، فضولية).
 * Months use the names common in the Levant (شباط، آب، أيلول …); digits stay Western,
 * as in the dates of the English page. Her name stays in Latin letters, as on the other
 * pages, until its Arabic spelling is confirmed; in running text she is هديل.
 */
import { identity, projectFacts, stackItems, type Content, type Project, type TimelineItem } from './content.ts';
import { content as en } from './content.ts';

export const ar: Content = {
  lang: 'ar',
  dir: 'rtl',

  meta: {
    title: 'Hadel Berawi | مهندسة حاسوب ومطوّرة ويب',
    description: 'معرض أعمال هديل، مهندسة حاسوب ومطوّرة ويب تبني تطبيقات متينة باستخدام Laravel و Inertia.js و React و Tailwind CSS.',
  },

  identity: { ...identity, roles: ['مهندسة حاسوب', 'مطوّرة ويب'] },

  ui: {
    skipToContent: 'انتقل إلى المحتوى',
    skipFilm: 'تخطَّ الفيلم',
    loading: 'جارٍ تحميل الفيلم',
    scrollHint: 'مرِّر',
    filmReady: 'الفيلم جاهز. مرِّر لتشاهده.',
    repository: 'المستودع',
    liveSite: 'زيارة الموقع',
    liveDemo: 'نسخة تجريبية',
    backToTop: 'العودة إلى البداية',
    technologies: 'التقنيات',
    language: 'اللغة',
  },

  filmNav: {
    label: 'أجزاء الفيلم',
    next: 'التالي',
    back: 'السابق',
    continued: 'تتمّة',
    intro: 'البداية',
    desk: 'ما أتعلّمه الآن',
    screen: 'معرض الأعمال',
  },

  intro: en.intro,

  film: {
    label:
      'فيلم قصير: تمشي هديل نحو الكاميرا في استوديو مظلم، ثم تُضاء الأنوار فتعقد ذراعيها. تتنحّى جانبًا، وتجلس إلى مكتب وتفتح حاسوبها المحمول، ثم تنتقل الكاميرا إلى ما خلفها وتدخل شاشة الحاسوب البيضاء.',
    stills: {
      'master-arms-crossed': 'هديل في استوديو مضاء، عاقدةً ذراعيها، بحجاب رمادي وقميص وردي.',
      'k1-step-aside': 'هديل تقف على اليمين وتمدّ كفّها المفتوحة نحو اليسار.',
      'k2-desk-closed': 'هديل تجلس إلى مكتب خشبي، ويداها على حاسوب محمول مغلق.',
      'k3-desk-open': 'هديل تجلس إلى المكتب وتكتب على الحاسوب المفتوح.',
      'k4-over-shoulder': 'مشهد من فوق كتف هديل نحو شاشة حاسوبها البيضاء.',
    },
  },

  about: {
    heading: 'نبذة عني',
    lead: 'أنا هديل، خرّيجة هندسة حاسوب ولديّ أساس متين في تطوير الويب. منظومة Laravel هي أساس عملي: Laravel و Inertia.js و React و Tailwind CSS.',
    body: [
      'أحبّ بناء تطبيقات ويب آمنة وقابلة للتوسّع، تجمع بين حسن الأداء وجمال المظهر. أهتمّ بالشيفرة النظيفة السهلة الصيانة، وبقواعد البيانات الفعّالة، وبواجهات برمجية تعمل بسلاسة.',
      'أتعلّم باستمرار وأستكشف التقنيات الجديدة، لأبني حلولًا تلبّي احتياجات حقيقية.',
    ],
  },

  deskLine: 'أتعلّم الآن تطوير الويب الحديث، من Next.js إلى أنظمة RAG والوكلاء الأذكياء.',

  stack: {
    heading: 'أدواتي في العمل',
    groups: [
      { title: 'الواجهة الأمامية', items: stackItems.frontend },
      { title: 'الواجهة الخلفية', items: stackItems.backend },
      { title: 'الأدوات', items: stackItems.tools },
    ],
  },

  learning: {
    heading: 'مسيرتي التعليمية',
    items: [
      { when: 'شباط 2020 – آب 2020', what: 'امتحان YÖS للطلاب الأجانب', where: 'الريحانية، هاتاي، تركيا' },
      { when: 'أيلول 2020 – تموز 2021', what: 'الشهادة الثانوية', where: 'الريحانية، هاتاي، تركيا' },
      {
        when: 'أيلول 2021 – حزيران 2025',
        what: 'بكالوريوس هندسة الحاسوب',
        where: 'جامعة بتليس إرن، بتليس، تركيا',
        details: [
          { label: 'مقرّرات ذات صلة', text: 'تطوير الويب، أنظمة قواعد البيانات، هندسة البرمجيات، الخوارزميات' },
          { label: 'مشروع التخرّج', text: 'SkillShareTime', href: '#project-skillsharetime' },
        ],
      },
      { when: 'أيار 2023', what: 'HTML و CSS', where: 'مقرّر جامعي' },
      { when: 'حزيران 2024', what: 'تطوير واجهات الويب الأمامية', where: 'BTK Akademi' },
      { when: 'كانون الأول 2024', what: 'DAKA Software Movement University Entry Program', where: 'BTK Akademi' },
      { when: 'شباط 2025', what: 'تدريب على Tailwind CSS', where: 'إرشاد خاص عبر الإنترنت' },
      { when: 'أيار 2025', what: 'Laravel ile Web Geliştirme (تطوير الويب باستخدام Laravel)', where: 'Udemy' },
    ] as TimelineItem[],
  },

  work: {
    heading: 'مسيرتي المهنية',
    items: [
      { when: 'آب 2024 – أيلول 2024', what: 'معلّمة علوم الحاسوب', where: 'مؤسسة كرم، الريحانية، تركيا' },
      { when: 'كانون الثاني 2025 – حزيران 2025', what: 'متدرّبة في تطوير الويب المتكامل (Full-stack)', where: 'smartcon GmbH، ماينتس، ألمانيا' },
      { when: 'آذار 2026 – نيسان 2026', what: 'متدرّبة في تطوير واجهات الويب', where: 'ZEED Creative Agency، سوريا' },
    ] as TimelineItem[],
  },

  growing: {
    heading: 'تعلّم لا يتوقف',
    lead: 'أنا فضولية بطبعي: تجذبني التقنيات الجديدة، ولا أتوقف عن صقل مهاراتي.',
    stack: 'منظومة Laravel هي أساس عملي، وبها أبني تطبيقات متينة يُعتمد عليها.',
    groups: [
      {
        title: 'ما أتعلّمه الآن',
        items: [
          { title: 'تطوير الويب الحديث', text: 'لا يقتصر الأمر على Next.js؛ فأنا أتعلّم تطوير الويب الحديث بكل جوانبه.' },
          {
            title: 'أنظمة RAG ومسارات العمل الوكيلة',
            text: 'أتعلّم كيف تُبنى تطبيقات الذكاء الاصطناعي الحديثة، من التوليد المعزَّز بالاسترجاع (RAG) إلى مسارات عمل يديرها وكلاء أذكياء.',
          },
        ],
      },
      {
        title: 'ما أطبّقه في عملي',
        items: [
          { title: 'الوكلاء أدواتُ عمل', text: 'أستخدم أدوات التطوير الحديثة، ومنها وكلاء الذكاء الاصطناعي، بكفاءة واحترافية.' },
          { title: 'تطبيقات الذكاء الاصطناعي', text: 'أطوّر تطبيقات قائمة على الذكاء الاصطناعي تضع تجربة المستخدم أولًا، وتقدّم حلولًا ناجعة.' },
          { title: 'الذكاء الاصطناعي في الأنظمة القديمة', text: 'أساعد العملاء وأقدّم لهم الاستشارة في دمج أنظمة الذكاء الاصطناعي بأنظمتهم القديمة.' },
          { title: 'واجهات برمجية متينة', text: 'أبني واجهات برمجة تطبيقات (APIs) متينة يُعتمد عليها.' },
        ],
      },
    ],
  },

  projects: {
    heading: 'المشاريع',
    items: [
      {
        ...projectFacts.skillsharetime,
        when: 'مشروع التخرّج، 2025',
        summary:
          'منصّة تعليمية يتبادل فيها الناس مهاراتهم عبر مكالمات الفيديو، ويتراسلون، ويجدون عروض عمل. بُنيت مكالمات الفيديو والمراسلة الفورية باستخدام WebRTC و WebSockets.',
      },
      {
        ...projectFacts.tapAbc,
        subtitle: 'منصّة تفاعلية لتعلّم القراءة بالطريقة الصوتية',
        when: 'نيسان – أيار 2026',
        summary:
          'موقع تسويقي وصفحات هبوط تعرّف الأهالي والمعلّمين بمنهج متعدّد المستويات لتعليم القراءة بالطريقة الصوتية. هوية بصرية قريبة من الأطفال، وتصميم متجاوب بالكامل، ونظام متعدّد اللغات مكتوب بلغة JavaScript الخالصة.',
      },
      {
        ...projectFacts.asianton,
        subtitle: 'منصّة لوجستية للشركات',
        when: 'كانون الثاني 2026',
        summary:
          'موقع تعريفي للشركة وصفحات هبوط تعرض خدمات التجارة العالمية على عملاء الأعمال. واجهة نظيفة واحترافية، بمكوّنات تفاعلية وحركات هادئة.',
      },
      {
        ...projectFacts.flowerShop,
        title: 'متجر الزهور',
        when: 'كانون الثاني – حزيران 2025',
        summary:
          'متجر إلكتروني متكامل فيه تصفّح للمنتجات، وسلّة مشتريات، وتسجيل دخول وإنشاء حساب، ونموذج تواصل تُحفظ رسائله في قاعدة بيانات.',
      },
      {
        ...projectFacts.onlineLearning,
        title: 'منصّة تعلّم إلكتروني',
        when: 'آب – أيلول 2024',
        summary:
          'دورات قائمة على الفيديو، لكل فيديو فيها أسئلة متابعة وتعليقات وإشعارات فورية، إلى جانب تسجيل الدخول وإدارة الدورات ولوحة تحكّم للمشرفين.',
      },
    ] as Project[],
  },

  skills: {
    heading: 'المهارات واللغات',
    languagesTitle: 'اللغات',
    languages: [
      { name: 'العربية', level: 'اللغة الأم' },
      { name: 'التركية', level: 'C2' },
      { name: 'الإنجليزية', level: 'C2' },
    ],
    notes: [
      { title: 'محور عملي', text: 'الواجهات الأمامية، وتصميم واجهة المستخدم وتجربته، والتصميم المتجاوب' },
      { title: 'ما يستهويني', text: 'الواجهات النظيفة، والحركة على الويب، والواجهات العصرية' },
      { title: 'أتعلّم الآن', text: 'تطوير الويب الحديث: Next.js، والمصادقة في الواجهات البرمجية، وأنظمة RAG، ومسارات العمل الوكيلة' },
    ],
  },

  contact: {
    heading: 'تواصلوا معي',
    labels: { email: 'البريد الإلكتروني', github: 'GitHub', linkedin: 'LinkedIn' },
  },

  footer: {
    note: 'صُنع الفيلم الافتتاحي بالذكاء الاصطناعي انطلاقًا من صور لهديل.',
  },
};
