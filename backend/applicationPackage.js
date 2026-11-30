export function isValidApplicationPackage(classesAvailed, classDuration) {
  return ['10', '15', '20'].includes(classesAvailed) && ['25', '50'].includes(classDuration);
}
