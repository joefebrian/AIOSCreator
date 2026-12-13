export type PeopleMode = "face" | "hands" | "none";

type SlideLike = {
  imageType: string;
  personVisible: boolean;
  faceVisible: boolean;
  productVisible: boolean;
  scene: string;
};

export function presentSlide<T extends SlideLike>(slide: T, mode: PeopleMode): T & { mappedFrom: string | null } {
  if (mode === "face") return { ...slide, mappedFrom: null };
  const from = slide.imageType;
  if (mode === "hands") {
    if (from === "selfie") {
      return {
        ...slide,
        imageType: "pov_hands",
        personVisible: true,
        faceVisible: false,
        productVisible: true,
        scene: `${slide.scene}. Hands hold the product in the same place. Face stays out of frame.`,
        mappedFrom: "selfie",
      };
    }
    if (from === "mirror") {
      return {
        ...slide,
        imageType: "pov_hands",
        personVisible: true,
        faceVisible: false,
        scene: `${slide.scene}. Hands in front of the mirror. The mirror does not reflect a face.`,
        mappedFrom: "mirror",
      };
    }
    return { ...slide, faceVisible: false, mappedFrom: null };
  }
  if (from === "selfie" || from === "mirror") {
    return {
      ...slide,
      imageType: "product_in_context",
      personVisible: false,
      faceVisible: false,
      productVisible: true,
      scene: `${slide.scene}. The same place, product only, no person.`,
      mappedFrom: from,
    };
  }
  if (from === "pov_hands") {
    return {
      ...slide,
      imageType: "flatlay",
      personVisible: false,
      faceVisible: false,
      productVisible: true,
      scene: `${slide.scene}. Flat lay of the same objects, no hands and no person.`,
      mappedFrom: "pov_hands",
    };
  }
  return { ...slide, personVisible: false, faceVisible: false, mappedFrom: null };
}
