import type { Vehicle } from '../settings.ts';

export const VEHICLE_IMAGES = {
  beam: require('../../assets/beam.png'),
  'car-blue': require('../../assets/car-blue.png'),
  'car-red': require('../../assets/car-red.png'),
  'car-black': require('../../assets/car-black.png'),
  'car-yellow': require('../../assets/car-yellow.png'),
  walker: require('../../assets/walker.png'),
};

export const VEHICLE_LABELS: Record<Vehicle, string> = {
  'car-blue': 'Voiture bleue',
  'car-red': 'Voiture rouge',
  'car-black': 'Voiture noire',
  'car-yellow': 'Voiture jaune',
  walker: 'Piéton',
  dot: 'Point',
};
