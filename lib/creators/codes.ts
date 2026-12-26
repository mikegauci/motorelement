const CREATOR_CODE = /^[A-Z0-9]{4,15}$/;
const SHOP_CODES = /^(WELCOME|THANKS|FRIEND|COMEBACK|MOTORELEMENT|GIFTCARD)|^BACK.{6}$/;
const OFFENSIVE =
  /FUCK|SHIT|CUNT|NIGG|FAGG|RETARD|WHORE|SLUT|BITCH|PUSSY|DICKH|COCKS|PORN|NAZI|HITLER|KKK|PEDO|WANK|TWAT/;
const LOOK_ALIKES: Record<string, string> = { "0": "O", "1": "I", "3": "E", "4": "A", "5": "S", "7": "T", "8": "B" };

export function isCreatorCode(code: string) {
  return CREATOR_CODE.test(code);
}

export function creatorCodeProblem(code: string): string | null {
  if (!isCreatorCode(code)) return "Use 4 to 15 letters and numbers, with no spaces.";
  const spelled = code.replace(/[0134578]/g, (digit) => LOOK_ALIKES[digit]);
  const letters = code.replace(/[0-9]/g, "");
  if ([code, spelled, letters].some((form) => SHOP_CODES.test(form))) {
    return "That looks like one of our own codes. Try your name or handle.";
  }
  if ([code, spelled, letters].some((form) => OFFENSIVE.test(form))) return "Please choose a different code.";
  return null;
}
