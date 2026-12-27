/**
 * EVERY PHOTO ON THE WEBSITE IS LISTED HERE.
 *
 * These are dummy photos from Unsplash. To replace one:
 *   1. Put your photo in  frontend/public/images  (for example  hero.jpg).
 *   2. Change its line below to:  photo('/images/hero.jpg', 'What the photo shows')
 *
 * A course, category or teacher photo added in the admin dashboard always wins over the one here.
 */
export interface SiteImage {
  src: string;
  /** Describes the photo for people who cannot see it. Leave empty if the photo is only decoration. */
  alt: string;
  /** Which part stays visible when the photo is cropped, for example 'center top' or '70% center'. */
  position?: string;
  /** Crops an Unsplash portrait around the face. */
  face?: boolean;
}

const photo = (src: string, alt: string, position?: string): SiteImage => ({ src, alt, position });
const unsplash = (id: string, alt: string, position?: string) => photo(`https://images.unsplash.com/photo-${id}`, alt, position);
const portrait = (id: string): SiteImage => ({ ...unsplash(id, 'Stock photograph, not a real Udvexa teacher'), face: true });

export const images = {
  /* Goal cards, by category web address. Transparent cutouts fit cleanly inside GoalSection arches. */
  goals: {
    neet: photo('/images/goal-neet.png', 'NEET aspirant in white coat with stethoscope', 'center bottom'),
    jee: photo('/images/goal-jee.png', 'JEE aspirant with headphones and laptop', 'center bottom'),
    foundation: photo('/images/goal-foundation.png', 'School student with backpack and notebooks', 'center bottom'),
  } as Record<string, SiteImage>,

  /* Homepage */
  banner: unsplash('1723288907604-a484edda02d3', 'A student with a backpack', 'center 30%'),
  /** Homepage hero. Swap the file in frontend/public/images to change it. */
  hero: photo('/images/hero-students.jpg', 'Udvexa students in navy and green polo shirts celebrating together', 'right top'),
  why: unsplash('1637589316488-6d4c41b335cd', 'Two students reading from the same book', '70% center'),
  liveClass: photo('/images/course-live-class.jpg', 'Indian students attending a classroom session with a smart board in a bright room', 'center 30%'),
  recordedClass: unsplash('1654063841940-76939eeb1c73', 'A student at a laptop in her room', 'center 70%'),
  admission: unsplash('1544456203-0af5a69f5789', 'A student reading alone at a long library table', 'center bottom'),

  /* USAT scholarship test page */
  usat: {
    hero: unsplash('1760420957123-08a562e52940', 'A boy sitting a written test in an exam hall', 'center 30%'),
    register: unsplash('1698993026848-f67c1eb7f989', 'A smiling student at his desk in class', '60% center'),
    test: unsplash('1629306262232-1f854b4b0b13', 'Students listening and taking notes in a classroom', 'center 40%'),
    scholarship: unsplash('1659352785645-61edc2ddbed4', 'A student raising his arms in celebration', 'center 30%'),
    about: unsplash('1573894998033-c0cef4ed722b', 'Schoolgirls paying attention in class', 'center 40%'),
  },

  /* Inner pages */
  aboutMain: photo('/images/about-mentorship.jpg', 'An Udvexa mentor explaining physics concepts and diagrams to students at a study table', 'center 25%'),
  aboutSecond: photo('/images/about-hero.jpg', 'Smiling Udvexa students in navy and green polo shirts celebrating together', 'center 20%'),
  cta: photo('/images/about-cta.jpg', 'Two confident Indian senior secondary students holding notebooks in a sunlit hallway', 'center 20%'),
  notFound: photo('/images/not-found-404.jpg', '3D purple 404 illustration with an astronaut student holding a laptop on a moon mound'),

  /* Course categories, by web address */
  categories: {
    jee: unsplash('1640070820570-ccf645e10a39', 'A student reading beside a window', 'center top'),
    neet: unsplash('1562789233-495f52b583dd', 'A student looking through a microscope'),
    foundation: unsplash('1692269725827-699e04a11cdf', 'Two schoolboys working through a book'),
  } as Record<string, SiteImage>,

  /* Courses, by web address */
  courses: {
    'jee-class-11': photo('/images/course-jee-class-11.jpg', 'A smiling student writing notes in a classroom', 'center 20%'),
    'jee-class-12': photo('/images/course-jee-class-12.jpg', 'A smiling student with a backpack on campus', 'center 20%'),
    'jee-dropper': unsplash('1637589308599-3478cc55510d', 'A student concentrating at a laptop'),
    'neet-class-11': photo('/images/course-neet-class-11.jpg', 'A medical aspirant wearing a white coat and stethoscope', 'center top'),
    'neet-class-12': unsplash('1682203534176-60f5d99da756', 'A student revising at a table'),
    'neet-dropper': unsplash('1766297248084-b32bacb4a1e4', 'A student using a microscope in a laboratory'),
    'foundation-class-6': unsplash('1692269725836-fbd72e98883f', 'Schoolchildren at their desks'),
    'foundation-class-7': unsplash('1692269725911-87697c558be1', 'Two schoolgirls writing in class'),
    'foundation-class-8': unsplash('1692269726060-9c604e06f63b', 'Two schoolboys studying together'),
    'foundation-class-9': photo('/images/course-foundation-class-9.jpg', 'A smiling Class 9 student writing in a Maths and Science notebook in a library', 'center 20%'),
    'foundation-class-10': photo('/images/course-foundation-class-10.jpg', 'A smiling Class 10 student studying with a laptop and notebooks at a sunlit desk', 'center 20%'),
  } as Record<string, SiteImage>,

  /* Teachers, by subject */
  faculty: {
    Physics: portrait('1601655781320-205e34c94eb1'),
    Chemistry: portrait('1656236607879-cd489955e17b'),
    Mathematics: portrait('1758685734463-98672a67dd1c'),
    Botany: portrait('1679138118375-47f78db3761d'),
    Zoology: portrait('1778692258270-bc0e80e975c0'),
    Science: portrait('1749700332258-775b1b6b9cd5'),
    Biology: portrait('1770627016447-cb9d29ed0398'),
    'Mental Ability': portrait('1782323709687-43675cbddd46'),
  } as Record<string, SiteImage>,
};

interface HasImage { slug: string; image: string }
export const categoryImage = (c: HasImage): SiteImage | undefined => (c.image ? photo(c.image, '') : images.categories[c.slug]);
export const courseImage = (c: HasImage & { category: { slug: string } | null }): SiteImage | undefined =>
  c.image ? photo(c.image, '') : (images.courses[c.slug] ?? images.categories[c.category?.slug ?? '']);
/** Stock portraits stand in for demo profiles only, so a real teacher is never shown with a stranger's face. */
export const facultyImage = (f: { name: string; subject: string; image: string; isDemo: boolean }): SiteImage | undefined =>
  f.image ? photo(f.image, f.name) : f.isDemo ? images.faculty[f.subject] : undefined;
