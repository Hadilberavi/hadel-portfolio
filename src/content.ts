/**
 * Every word on the site lives in this file and in the two beside it:
 *   content.ts     English, plus what all three pages share (her name, links, the projects' facts)
 *   content.ar.ts  Arabic   (served at /ar)
 *   content.tr.ts  Turkish  (served at /tr)
 * Edit or translate the words there; the layout code never needs to change.
 * The Arabic and Turkish texts are written for their readers, not word for word.
 *
 * Open TODOs (search these files for "TODO"):
 *   - consoleMessage: the personal message printed in the browser console
 *   - identity.linkedin: profile URL (the link stays hidden while this is empty)
 *   - work: the current role (the row stays hidden while it is commented out)
 */

export interface TimelineItem {
  /** Shown as written, for example "Sep 2021 to Jun 2025". */
  when: string;
  what: string;
  where: string;
  /** Optional extra lines under the entry. */
  details?: { label: string; text: string; href?: string }[];
}

export interface Project {
  id: string;
  title: string;
  /** Short line after the title, for example "Corporate Logistics Platform". */
  subtitle?: string;
  when: string;
  summary: string;
  tech: string[];
  /** Only links that really exist. Leave empty when there is none. */
  links: { label: string; href: string }[];
}

// ------------------------------------------------------------------ shared by all pages

// TODO: replace this placeholder with your personal message to Hadel.
// It is printed, styled, in the browser console when the page loads (on every language).
export const consoleMessage = '[PERSONAL MESSAGE FROM ME TO HADEL]';

/** Her name, links and address. The same on every page; only the roles are translated. */
export const identity = {
  firstName: 'Hadel',
  lastName: 'Berawi',
  github: 'https://github.com/Hadilberavi',
  // TODO: add the LinkedIn profile URL. The link is hidden while this is empty.
  linkedin: '',
  email: 'berawihadel@gmail.com',
  /** Set to false to hide the email address everywhere on the site. */
  showEmail: true,
};

/** Scene 0: the line that is typed on the dark page. Code, so the same in every language. */
const introCode = [
  { text: 'const', kind: 'keyword' },
  { text: ' ' },
  { text: 'developer', kind: 'name' },
  { text: ' = ' },
  { text: '"Hadel Berawi"', kind: 'string' },
  { text: ';' },
] as { text: string; kind?: 'keyword' | 'name' | 'string' }[];

/** The technologies in the stack scene and in the skills section. Only the group titles are translated. */
export const stackItems = {
  frontend: ['HTML', 'CSS', 'JavaScript', 'Tailwind CSS', 'Alpine.js', 'React', 'Inertia.js'],
  backend: ['PHP', 'Laravel', 'SQL / MySQL', 'RESTful APIs', 'WebSockets', 'WebRTC'],
  tools: ['Git', 'Postman', 'VS Code'],
};

/** The facts of each project: its id, name, technologies and links. The words around them are per language. */
export const projectFacts = {
  skillsharetime: { id: 'skillsharetime', title: 'SkillShareTime', tech: ['Laravel', 'Alpine.js', 'Tailwind CSS', 'WebRTC', 'WebSockets'], links: [] },
  tapAbc: { id: 'tap-abc', title: 'TAP-ABC', tech: ['JavaScript (ES6+)', 'HTML5', 'CSS3', 'Vite', 'Tailwind CSS'], links: [] },
  asianton: {
    id: 'asianton',
    title: 'ASIANTON',
    tech: ['JavaScript (ES6+)', 'HTML5', 'CSS3', 'Vite', 'Tailwind CSS', 'Alpine.js'],
    // Both checked on 20 Dec 2026: the repository is public and its README names asianton.com as the live site.
    links: [
      { label: 'liveSite', href: 'https://asianton.com/' },
      { label: 'repository', href: 'https://github.com/Hadilberavi/asianton' },
    ],
  },
  flowerShop: {
    id: 'flower-shop',
    title: 'Flower Shop',
    tech: ['HTML5', 'CSS3', 'SASS', 'JavaScript (ES6)', 'Bootstrap', 'EJS', 'Node.js', 'Express.js', 'MongoDB'],
    // Both checked on 20 Dec 2026: public repository with a static demo on GitHub Pages.
    links: [
      { label: 'liveDemo', href: 'https://hadilberavi.github.io/flower-store/' },
      { label: 'repository', href: 'https://github.com/Hadilberavi/flower-store' },
    ],
  },
  onlineLearning: { id: 'online-learning', title: 'Online Learning Platform', tech: ['Laravel', 'PHP', 'Blade', 'SQLite', 'Tailwind CSS', 'JavaScript'], links: [] },
} satisfies Record<string, Pick<Project, 'id' | 'title' | 'tech' | 'links'>>;

// ------------------------------------------------------------------ English

export const content = {
  lang: 'en',
  dir: 'ltr' as 'ltr' | 'rtl',

  meta: {
    title: 'Hadel Berawi, Computer Engineer and Web Developer',
    description:
      'Portfolio of Hadel Berawi, a computer engineer and web developer who works with Laravel, Inertia.js, React and Tailwind CSS.',
  },

  identity: { ...identity, roles: ['Computer Engineer', 'Web Developer'] },

  /** Small interface texts. */
  ui: {
    skipToContent: 'Skip to content',
    skipFilm: 'Skip the film',
    loading: 'loading the film',
    scrollHint: 'scroll',
    filmReady: 'The film is ready. Scroll to play it.',
    repository: 'Repository',
    liveSite: 'Live site',
    liveDemo: 'Live demo',
    backToTop: 'Back to top',
    /** Read out for the list of technologies under each project. */
    technologies: 'Technologies',
    /** Read out for the links to the other languages. */
    language: 'Language',
  },

  /**
   * The two buttons in the film. Each one shows the name of the part it leads to.
   * Parts that have a heading of their own use that heading (About, What I work with,
   * the first section of the page); the names of the others are here.
   */
  filmNav: {
    label: 'Parts of the film',
    /** Read out before the name, for screen readers: "Next: About". */
    next: 'Next',
    back: 'Back',
    /** On a phone a long text has a second stop: "About, continued". */
    continued: 'continued',
    intro: 'Intro',
    desk: 'Currently learning',
    screen: 'Portfolio',
  },

  intro: { code: introCode },

  /** Descriptions of the film and its stills, for screen readers and for image fallbacks. */
  film: {
    label:
      'Short film. Hadel walks toward the camera in a dark studio, the lights come up and she crosses her arms. She steps aside, sits down at a desk and opens her laptop. The camera moves behind her and into the white laptop screen.',
    stills: {
      'master-arms-crossed': 'Hadel Berawi stands in a bright studio with her arms crossed. She wears a grey hijab and a pink shirt.',
      'k1-step-aside': 'Hadel stands on the right and holds out an open palm toward the left.',
      'k2-desk-closed': 'Hadel sits at a wooden desk with her hands on a closed laptop.',
      'k3-desk-open': 'Hadel sits at the desk and types on the open laptop.',
      'k4-over-shoulder': 'View over Hadel’s shoulder onto the white screen of her laptop.',
    } as Record<string, string>,
  },

  about: {
    heading: 'About',
    lead: 'I’m Hadel, a computer engineering graduate with a solid background in web development. The Laravel stack is my main one: Laravel, Inertia.js, React and Tailwind CSS.',
    body: [
      'I enjoy building secure and scalable web applications that are both functional and visually appealing. I focus on clean, maintainable code, efficient databases and seamless APIs.',
      'I’m always learning and exploring new technologies to build solutions that meet real needs.',
    ],
  },

  /** Scene 3: one short line while she walks to the desk. Leave empty for no text. */
  deskLine: 'Currently learning modern web development, from Next.js to RAG systems and AI agents.',

  stack: {
    heading: 'What I work with',
    groups: [
      { title: 'Frontend', items: stackItems.frontend },
      { title: 'Backend', items: stackItems.backend },
      { title: 'Tools', items: stackItems.tools },
    ],
  },

  learning: {
    heading: 'Learning journey',
    items: [
      { when: 'Feb 2020 to Aug 2020', what: 'YÖS exam', where: 'Reyhanlı, Hatay, Turkey' },
      { when: 'Sep 2020 to Jul 2021', what: 'High School Diploma', where: 'Reyhanlı, Hatay, Turkey' },
      {
        when: 'Sep 2021 to Jun 2025',
        what: 'Bachelor of Computer Engineering',
        where: 'Bitlis Eren University, Bitlis, Turkey',
        details: [
          { label: 'Relevant courses', text: 'Web Development, Database Systems, Software Engineering, Algorithms' },
          { label: 'Final-year project', text: 'SkillShareTime', href: '#project-skillsharetime' },
        ],
      },
      { when: 'May 2023', what: 'HTML & CSS', where: 'University course' },
      { when: 'Jun 2024', what: 'Front-End Web Development', where: 'BTK Akademi' },
      { when: 'Dec 2024', what: 'DAKA Software Movement University Entry Program', where: 'BTK Akademi' },
      { when: 'Feb 2025', what: 'Tailwind CSS Training', where: 'Private online mentorship' },
      { when: 'May 2025', what: 'Laravel ile Web Geliştirme (Web Development with Laravel)', where: 'Udemy' },
    ] as TimelineItem[],
  },

  work: {
    heading: 'Work journey',
    items: [
      { when: 'Aug 2024 to Sep 2024', what: 'Computer Science Teacher', where: 'Karam Foundation, Reyhanlı, Turkey' },
      { when: 'Jan 2025 to Jun 2025', what: 'Full-stack Web Developer Intern', where: 'smartcon GmbH, Mainz, Germany' },
      { when: 'Mar 2026 to Apr 2026', what: 'Frontend Web Developer Intern', where: 'ZEED Creative Agency, Syria' },
      // TODO: add the current role. Remove the two slashes and fill in the three fields (and the same row in content.ar.ts and content.tr.ts).
      // { when: 'Month Year to present', what: 'Role', where: 'Company, City, Country' },
    ] as TimelineItem[],
  },

  /**
   * Where she is growing: what she is learning now and what she already puts into
   * practice. Between the work journey and the projects.
   */
  growing: {
    heading: 'Where I’m growing',
    lead: 'I’m a curious person. New technologies draw me in, and I never stop improving my skills.',
    stack: 'My main stack is Laravel. With it, I deliver robust and solid applications.',
    groups: [
      {
        title: 'What I’m learning',
        items: [
          { title: 'Modern web development', text: 'Next.js is only one part of it: I’m learning modern web development as a whole.' },
          { title: 'RAG and agentic workflows', text: 'How modern AI applications are built, from retrieval-augmented generation (RAG) to workflows run by agents.' },
        ],
      },
      {
        title: 'What I put into practice',
        items: [
          { title: 'Agents as working tools', text: 'I use modern development tools, AI agents among them, in an efficient and professional way.' },
          { title: 'AI applications', text: 'I develop AI-based applications that put the user experience first and deliver good solutions.' },
          { title: 'AI for legacy systems', text: 'I assist and advise clients on integrating AI systems into their legacy systems.' },
          { title: 'APIs', text: 'I build APIs that are robust and reliable.' },
        ],
      },
    ],
  },

  projects: {
    heading: 'Projects',
    items: [
      {
        ...projectFacts.skillsharetime,
        when: 'Final-year project, 2025',
        summary:
          'A learning platform where people share their skills through video conferencing, chat with each other and find job offers. Real-time video and messaging are built with WebRTC and WebSockets.',
      },
      {
        ...projectFacts.tapAbc,
        subtitle: 'Interactive Phonics Learning Platform',
        when: 'Apr to May 2026',
        summary:
          'Marketing website and landing pages that introduce a multi-level phonics curriculum to parents and educators. Child-friendly visual identity, fully responsive, with a custom multilingual system written in vanilla JavaScript.',
      },
      {
        ...projectFacts.asianton,
        subtitle: 'Corporate Logistics Platform',
        when: 'Jan 2026',
        summary:
          'Corporate marketing website and landing pages presenting global trade services to B2B clients. Clean, professional UI with interactive components and subtle animations.',
      },
      {
        ...projectFacts.flowerShop,
        when: 'Jan to Jun 2025',
        summary:
          'Full-stack e-commerce site with product browsing, a shopping cart, login and registration, and a contact form stored in a database.',
      },
      {
        ...projectFacts.onlineLearning,
        when: 'Aug to Sep 2024',
        summary:
          'Video-based courses where each video has follow-up questions, comments and real-time notifications, plus authentication, course management and an admin dashboard.',
      },
    ] as Project[],
  },

  skills: {
    heading: 'Skills and languages',
    languagesTitle: 'Languages',
    languages: [
      { name: 'Arabic', level: 'Native' },
      { name: 'Turkish', level: 'C2' },
      { name: 'English', level: 'C2' },
    ],
    /** From Hadel's GitHub profile, and what she is learning now. */
    notes: [
      { title: 'Focus', text: 'Frontend, UI/UX and responsive web design' },
      { title: 'Interested in', text: 'Clean UI, web animation and modern interfaces' },
      { title: 'Currently learning', text: 'Modern web development: Next.js, API authentication, RAG systems and agentic workflows' },
    ],
  },

  contact: {
    heading: 'Contact',
    labels: { email: 'Email', github: 'GitHub', linkedin: 'LinkedIn' },
  },

  footer: {
    note: 'The intro film was created with AI from photos of Hadel.',
  },
};

export type Content = typeof content;
