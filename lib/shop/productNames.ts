const storefrontNames = new Map([
  ["Classic Tee", "Custom Car T-Shirt"],
  ["Heavyweight Hoodie", "Custom Car Hoodie"],
  ["Ceramic Mug", "Custom Car Mug"],
  ["Satin Poster", "Custom Car Poster"],
  ["Matte Canvas", "Custom Car Canvas Print"],
]);

export function storefrontName(name: string): string {
  return storefrontNames.get(name) ?? name;
}
