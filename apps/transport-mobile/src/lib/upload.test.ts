import { fitWithin } from './upload';

jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('expo-image-picker', () => ({}));
jest.mock('react-native', () => ({ Image: {} }));

describe('fitWithin', () => {
  it('shrinks the longer side to the limit, keeping the proportion', () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500, resized: true });
    expect(fitWithin(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000, resized: true });
  });

  it('never scales a small photo up', () => {
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600, resized: false });
  });
});
