import { extractYoutubeId } from './youtube.util';

describe('extractYoutubeId', () => {
  it.each([
    ['https://www.youtube.com/watch?v=ultWZbUMPL8', 'ultWZbUMPL8'],
    ['https://youtu.be/ultWZbUMPL8', 'ultWZbUMPL8'],
    ['https://youtu.be/ultWZbUMPL8?t=30', 'ultWZbUMPL8'],
    ['https://www.youtube.com/shorts/ultWZbUMPL8', 'ultWZbUMPL8'],
    ['https://www.youtube.com/embed/ultWZbUMPL8', 'ultWZbUMPL8'],
    ['https://m.youtube.com/watch?v=ultWZbUMPL8&list=abc', 'ultWZbUMPL8'],
  ])('parses %s', (url, expected) => {
    expect(extractYoutubeId(url)).toBe(expected);
  });

  it.each(['https://vimeo.com/12345', 'not a url', 'https://youtube.com/watch?v=short', ''])(
    'rejects %s',
    (url) => {
      expect(extractYoutubeId(url)).toBeNull();
    },
  );
});
