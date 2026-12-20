/**
 * The Turkish page (/tr). Written for Turkish readers, not translated word for word.
 * Places in Turkey drop the country ("Reyhanlı, Hatay"), course and school names use
 * their Turkish form, and technical terms stay as Turkish developers say them
 * (frontend, backend, API).
 */
import { identity, projectFacts, stackItems, type Content, type Project, type TimelineItem } from './content.ts';
import { content as en } from './content.ts';

export const tr: Content = {
  lang: 'tr',
  dir: 'ltr',

  meta: {
    title: 'Hadel Berawi, Bilgisayar Mühendisi ve Web Geliştirici',
    description: 'Laravel, Inertia.js, React ve Tailwind CSS ile çalışan bilgisayar mühendisi ve web geliştirici Hadel Berawi’nin portfolyosu.',
  },

  identity: { ...identity, roles: ['Bilgisayar Mühendisi', 'Web Geliştirici'] },

  ui: {
    skipToContent: 'İçeriğe geç',
    skipFilm: 'Filmi geç',
    loading: 'film yükleniyor',
    scrollHint: 'kaydır',
    filmReady: 'Film hazır. İzlemek için kaydırın.',
    repository: 'Kaynak kod',
    liveSite: 'Canlı site',
    liveDemo: 'Canlı demo',
    backToTop: 'Başa dön',
    technologies: 'Teknolojiler',
    language: 'Dil',
  },

  filmNav: {
    label: 'Filmin bölümleri',
    next: 'Sonraki',
    back: 'Önceki',
    continued: 'devamı',
    intro: 'Giriş',
    desk: 'Şu an öğrendiklerim',
    screen: 'Portfolyo',
  },

  intro: en.intro,

  film: {
    label:
      'Kısa film. Hadel karanlık bir stüdyoda kameraya doğru yürüyor; ışıklar yanıyor ve kollarını kavuşturuyor. Kenara çekiliyor, bir masaya oturup dizüstü bilgisayarını açıyor. Kamera arkasına geçip bilgisayarın beyaz ekranına giriyor.',
    stills: {
      'master-arms-crossed': 'Hadel Berawi aydınlık bir stüdyoda kollarını kavuşturmuş duruyor. Gri bir başörtüsü ve pembe bir gömlek giyiyor.',
      'k1-step-aside': 'Hadel sağda duruyor ve açık avucunu sola doğru uzatıyor.',
      'k2-desk-closed': 'Hadel ahşap bir masada oturuyor, elleri kapalı bir dizüstü bilgisayarın üzerinde.',
      'k3-desk-open': 'Hadel masada oturmuş, açık dizüstü bilgisayarında yazıyor.',
      'k4-over-shoulder': 'Hadel’in omzunun üzerinden dizüstü bilgisayarının beyaz ekranına bakış.',
    },
  },

  about: {
    heading: 'Hakkımda',
    lead: 'Ben Hadel; web geliştirmede sağlam bir altyapıya sahip, bilgisayar mühendisliği mezunuyum. Ana teknoloji yığınım Laravel ekosistemi: Laravel, Inertia.js, React ve Tailwind CSS.',
    body: [
      'Hem işlevsel hem de göze hitap eden, güvenli ve ölçeklenebilir web uygulamaları geliştirmeyi seviyorum. Temiz ve bakımı kolay koda, verimli veritabanlarına ve sorunsuz çalışan API’lere önem veriyorum.',
      'Gerçek ihtiyaçlara cevap veren çözümler üretmek için sürekli öğreniyor, yeni teknolojileri keşfediyorum.',
    ],
  },

  deskLine: 'Şu an modern web geliştirmeyi öğreniyorum: Next.js’ten RAG sistemlerine ve yapay zekâ ajanlarına.',

  stack: {
    heading: 'Çalıştığım teknolojiler',
    groups: [
      { title: 'Frontend', items: stackItems.frontend },
      { title: 'Backend', items: stackItems.backend },
      { title: 'Araçlar', items: stackItems.tools },
    ],
  },

  learning: {
    heading: 'Eğitim yolculuğum',
    items: [
      { when: 'Şubat 2020 – Ağustos 2020', what: 'YÖS sınavı', where: 'Reyhanlı, Hatay' },
      { when: 'Eylül 2020 – Temmuz 2021', what: 'Lise diploması', where: 'Reyhanlı, Hatay' },
      {
        when: 'Eylül 2021 – Haziran 2025',
        what: 'Bilgisayar Mühendisliği Lisansı',
        where: 'Bitlis Eren Üniversitesi, Bitlis',
        details: [
          { label: 'İlgili dersler', text: 'Web Geliştirme, Veritabanı Sistemleri, Yazılım Mühendisliği, Algoritmalar' },
          { label: 'Bitirme projesi', text: 'SkillShareTime', href: '#project-skillsharetime' },
        ],
      },
      { when: 'Mayıs 2023', what: 'HTML ve CSS', where: 'Üniversite dersi' },
      { when: 'Haziran 2024', what: 'Front-End Web Geliştirme', where: 'BTK Akademi' },
      { when: 'Aralık 2024', what: 'DAKA Software Movement University Entry Program', where: 'BTK Akademi' },
      { when: 'Şubat 2025', what: 'Tailwind CSS Eğitimi', where: 'Özel çevrimiçi mentorluk' },
      { when: 'Mayıs 2025', what: 'Laravel ile Web Geliştirme', where: 'Udemy' },
    ] as TimelineItem[],
  },

  work: {
    heading: 'İş deneyimim',
    items: [
      { when: 'Ağustos 2024 – Eylül 2024', what: 'Bilgisayar Bilimleri Öğretmeni', where: 'Karam Foundation, Reyhanlı' },
      { when: 'Ocak 2025 – Haziran 2025', what: 'Full-stack Web Geliştirici Stajyeri', where: 'smartcon GmbH, Mainz, Almanya' },
      { when: 'Mart 2026 – Nisan 2026', what: 'Frontend Web Geliştirici Stajyeri', where: 'ZEED Creative Agency, Suriye' },
    ] as TimelineItem[],
  },

  growing: {
    heading: 'Durmadan öğreniyorum',
    lead: 'Meraklı biriyim: yeni teknolojiler beni hep kendine çeker ve becerilerimi geliştirmeyi hiç bırakmam.',
    stack: 'Ana teknoloji yığınım Laravel; sağlam ve güvenilir uygulamaları onunla hayata geçiriyorum.',
    groups: [
      {
        title: 'Şu an öğrendiklerim',
        items: [
          { title: 'Modern web geliştirme', text: 'Next.js işin yalnızca bir parçası; modern web geliştirmeyi bir bütün olarak öğreniyorum.' },
          {
            title: 'RAG ve ajan tabanlı iş akışları',
            text: 'Modern yapay zekâ uygulamalarının nasıl kurulduğunu öğreniyorum: geri getirmeyle zenginleştirilmiş üretimden (RAG) ajanların yürüttüğü iş akışlarına kadar.',
          },
        ],
      },
      {
        title: 'İşimde uyguladıklarım',
        items: [
          { title: 'Çalışma aracı olarak ajanlar', text: 'Yapay zekâ ajanları dahil modern geliştirme araçlarını verimli ve profesyonel biçimde kullanıyorum.' },
          { title: 'Yapay zekâ uygulamaları', text: 'Kullanıcı deneyimini merkeze alan ve iyi çözümler sunan yapay zekâ tabanlı uygulamalar geliştiriyorum.' },
          { title: 'Eski sistemlere yapay zekâ', text: 'Müşterilere, yapay zekâ sistemlerini eski (legacy) sistemlerine entegre etme konusunda destek ve danışmanlık veriyorum.' },
          { title: 'API’ler', text: 'Sağlam ve güvenilir API’ler geliştiriyorum.' },
        ],
      },
    ],
  },

  projects: {
    heading: 'Projeler',
    items: [
      {
        ...projectFacts.skillsharetime,
        when: 'Bitirme projesi, 2025',
        summary:
          'İnsanların görüntülü görüşmeyle becerilerini paylaştığı, birbirleriyle yazıştığı ve iş ilanları bulduğu bir öğrenme platformu. Gerçek zamanlı görüntü ve mesajlaşma WebRTC ve WebSockets ile geliştirildi.',
      },
      {
        ...projectFacts.tapAbc,
        subtitle: 'Etkileşimli Fonetik Okuma Platformu',
        when: 'Nisan – Mayıs 2026',
        summary:
          'Çok seviyeli bir fonetik okuma müfredatını velilere ve eğitimcilere tanıtan tanıtım sitesi ve açılış sayfaları. Çocuklara hitap eden görsel kimlik, tamamen duyarlı tasarım ve saf JavaScript ile yazılmış özel bir çok dilli sistem.',
      },
      {
        ...projectFacts.asianton,
        subtitle: 'Kurumsal Lojistik Platformu',
        when: 'Ocak 2026',
        summary:
          'Küresel ticaret hizmetlerini B2B müşterilere tanıtan kurumsal web sitesi ve açılış sayfaları. Etkileşimli bileşenler ve incelikli animasyonlarla sade, profesyonel bir arayüz.',
      },
      {
        ...projectFacts.flowerShop,
        title: 'Çiçek Mağazası',
        when: 'Ocak – Haziran 2025',
        summary:
          'Ürün gezinme, alışveriş sepeti, giriş ve kayıt ile mesajları veritabanına kaydedilen bir iletişim formu içeren full-stack e-ticaret sitesi.',
      },
      {
        ...projectFacts.onlineLearning,
        title: 'Çevrimiçi Öğrenme Platformu',
        when: 'Ağustos – Eylül 2024',
        summary:
          'Her videonun ardından sorular, yorumlar ve anlık bildirimler sunan video tabanlı kurslar; ayrıca kimlik doğrulama, kurs yönetimi ve bir yönetim paneli.',
      },
    ] as Project[],
  },

  skills: {
    heading: 'Yetenekler ve diller',
    languagesTitle: 'Diller',
    languages: [
      { name: 'Arapça', level: 'Ana dil' },
      { name: 'Türkçe', level: 'C2' },
      { name: 'İngilizce', level: 'C2' },
    ],
    notes: [
      { title: 'Odak', text: 'Frontend, UI/UX ve duyarlı web tasarımı' },
      { title: 'İlgi alanları', text: 'Sade arayüzler, web animasyonu ve modern arayüzler' },
      { title: 'Şu an öğrendiklerim', text: 'Modern web geliştirme: Next.js, API kimlik doğrulama, RAG sistemleri ve ajan tabanlı iş akışları' },
    ],
  },

  contact: {
    heading: 'İletişim',
    labels: { email: 'E-posta', github: 'GitHub', linkedin: 'LinkedIn' },
  },

  footer: {
    note: 'Giriş filmi, Hadel’in fotoğraflarından yapay zekâ ile oluşturuldu.',
  },
};
