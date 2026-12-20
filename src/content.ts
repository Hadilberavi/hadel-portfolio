/**
 * Every word on the site lives in this file.
 * Edit or translate it here; the layout code never needs to change.
 *
 * Open TODOs (search this file for "TODO"):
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

export const content = {
  lang: 'en',

  meta: {
    title: 'Hadel Berawi, Computer Engineer and Web Developer',
    description:
      'Portfolio of Hadel Berawi, a computer engineer and web developer who works with Laravel, Inertia.js, React and Tailwind CSS.',
  },

  // TODO: replace this placeholder with your personal message to Hadel.
  // It is printed, styled, in the browser console when the page loads.
  consoleMessage: '[PERSONAL MESSAGE FROM ME TO HADEL]',

  identity: {
    firstName: 'Hadel',
    lastName: 'Berawi',
    roles: ['Computer Engineer', 'Web Developer'],
    github: 'https://github.com/Hadilberavi',
    // TODO: add the LinkedIn profile URL. The link is hidden while this is empty.
    linkedin: '',
    email: 'berawihadel@gmail.com',
    /** Set to false to hide the email address everywhere on the site. */
    showEmail: true,
  },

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

  /** Scene 0: the line that is typed on the dark page. */
  intro: {
    code: [
      { text: 'const', kind: 'keyword' },
      { text: ' ' },
      { text: 'developer', kind: 'name' },
      { text: ' = ' },
      { text: '"Hadel Berawi"', kind: 'string' },
      { text: ';' },
    ] as { text: string; kind?: 'keyword' | 'name' | 'string' }[],
  },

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
    lead: 'I’m Hadel, a computer engineering graduate with a solid background in web development, especially with Laravel, Inertia.js, React and Tailwind CSS.',
    body: [
      'I enjoy building secure and scalable web applications that are both functional and visually appealing. I focus on clean, maintainable code, efficient databases and seamless APIs.',
      'I’m always learning and exploring new technologies to build solutions that meet real needs.',
    ],
  },

  /** Scene 3: one short line while she walks to the desk. Leave empty for no text. */
  deskLine: 'Currently learning Next.js and API authentication.',

  stack: {
    heading: 'What I work with',
    groups: [
      { title: 'Frontend', items: ['HTML', 'CSS', 'JavaScript', 'Tailwind CSS', 'Alpine.js', 'React', 'Inertia.js'] },
      { title: 'Backend', items: ['PHP', 'Laravel', 'SQL / MySQL', 'RESTful APIs', 'WebSockets', 'WebRTC'] },
      { title: 'Tools', items: ['Git', 'Postman', 'VS Code'] },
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
      // TODO: add the current role. Remove the two slashes and fill in the three fields.
      // { when: 'Month Year to present', what: 'Role', where: 'Company, City, Country' },
    ] as TimelineItem[],
  },

  projects: {
    heading: 'Projects',
    items: [
      {
        id: 'skillsharetime',
        title: 'SkillShareTime',
        when: 'Final-year project, 2025',
        summary:
          'A learning platform where people share their skills through video conferencing, chat with each other and find job offers. Real-time video and messaging are built with WebRTC and WebSockets.',
        tech: ['Laravel', 'Alpine.js', 'Tailwind CSS', 'WebRTC', 'WebSockets'],
        links: [],
      },
      {
        id: 'tap-abc',
        title: 'TAP-ABC',
        subtitle: 'Interactive Phonics Learning Platform',
        when: 'Apr to May 2026',
        summary:
          'Marketing website and landing pages that introduce a multi-level phonics curriculum to parents and educators. Child-friendly visual identity, fully responsive, with a custom multilingual system written in vanilla JavaScript.',
        tech: ['JavaScript (ES6+)', 'HTML5', 'CSS3', 'Vite', 'Tailwind CSS'],
        links: [],
      },
      {
        id: 'asianton',
        title: 'ASIANTON',
        subtitle: 'Corporate Logistics Platform',
        when: 'Jan 2026',
        summary:
          'Corporate marketing website and landing pages presenting global trade services to B2B clients. Clean, professional UI with interactive components and subtle animations.',
        tech: ['JavaScript (ES6+)', 'HTML5', 'CSS3', 'Vite', 'Tailwind CSS', 'Alpine.js'],
        // Both checked on 20 Dec 2026: the repository is public and its README names asianton.com as the live site.
        links: [
          { label: 'liveSite', href: 'https://asianton.com/' },
          { label: 'repository', href: 'https://github.com/Hadilberavi/asianton' },
        ],
      },
      {
        id: 'flower-shop',
        title: 'Flower Shop',
        when: 'Jan to Jun 2025',
        summary:
          'Full-stack e-commerce site with product browsing, a shopping cart, login and registration, and a contact form stored in a database.',
        tech: ['HTML5', 'CSS3', 'SASS', 'JavaScript (ES6)', 'Bootstrap', 'EJS', 'Node.js', 'Express.js', 'MongoDB'],
        // Both checked on 20 Dec 2026: public repository with a static demo on GitHub Pages.
        links: [
          { label: 'liveDemo', href: 'https://hadilberavi.github.io/flower-store/' },
          { label: 'repository', href: 'https://github.com/Hadilberavi/flower-store' },
        ],
      },
      {
        id: 'online-learning',
        title: 'Online Learning Platform',
        when: 'Aug to Sep 2024',
        summary:
          'Video-based courses where each video has follow-up questions, comments and real-time notifications, plus authentication, course management and an admin dashboard.',
        tech: ['Laravel', 'PHP', 'Blade', 'SQLite', 'Tailwind CSS', 'JavaScript'],
        links: [],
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
    /** From Hadel's GitHub profile. */
    notes: [
      { title: 'Focus', text: 'Frontend, UI/UX and responsive web design' },
      { title: 'Interested in', text: 'Clean UI, web animation and modern interfaces' },
      { title: 'Currently learning', text: 'Next.js and API authentication' },
    ],
  },

  contact: {
    heading: 'Contact',
    portraitAlt: 'Portrait of Hadel Berawi, smiling, in a grey hijab and a pink shirt.',
    labels: { email: 'Email', github: 'GitHub', linkedin: 'LinkedIn' },
  },

  footer: {
    note: 'The intro film was created with AI from photos of Hadel.',
  },
};

export type Content = typeof content;
