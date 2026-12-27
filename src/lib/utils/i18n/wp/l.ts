/* Teksten voor "Klaar voor klanten" (dec 2026): eerste start, aanmelden en instellingen. Sleutels beginnen met 'l'. */
export const nl = {
  lWelcome: 'Welkom, {name}',
  lWelcomeNoName: 'Welkom bij Scent Lab',
  lWelcomeSub: 'In een paar stappen maak je hier je eerste parfum.',
  lStartTitle: 'Je eerste parfum',
  lStartCount: '{done} van {total} klaar',
  lStartDone: 'Klaar',

  lStepLibrary: 'Zet je grondstoffen klaar',
  lStepLibraryHelp: 'Begin met {n} veelgebruikte grondstoffen, met foto, plaats in de piramide en IFRA-limiet. Wat je niet hebt, haal je later weg.',
  lStepLibraryHelpPro: 'Haal je eigen lijst binnen uit Excel of CSV, of begin met {n} veelgebruikte grondstoffen.',
  lStepLibraryOwn: 'Eigen lijst importeren',
  lStepIdea: 'Begin een idee',
  lStepIdeaHelp: 'Een naam, een sfeer of een paar geuren is genoeg.',
  lStepBatch: 'Maak je eerste proefbatch',
  lStepBatchHelp: 'Bouw je formule in The Lab en kies dan Batch maken. Je krijgt een weeglijst.',
  lStepBatchDo: 'Open The Lab',
  lStepSmell: 'Ruik en noteer',
  lStepSmellHelp: 'Weeg je batch, ruik eraan en bewaar een ruiknotitie. Zo weet je wat de volgende versie nodig heeft.',
  lStepSmellDo: 'Open je batch',
  lStepFinish: 'Rond je geur af',
  lStepFinishHelp: 'Tevreden? Zet het idee op afgerond.',
  lStepFinishDo: 'Open je idee',

  lLibTitle: 'Begin met de startbibliotheek',
  lLibHelp: '{n} veelgebruikte grondstoffen, met foto, plaats in de piramide en IFRA-limiet. Je past alles later aan.',
  lLibAdd: '{n} grondstoffen toevoegen',
  lLibDone: '{n} grondstoffen toegevoegd.',
  lStockUntracked: 'Nog niet bijgehouden',
  lStockUntrackedHelp: 'Je houdt nog geen voorraad bij. Vul bij een grondstof in hoeveel je hebt, dan zie je hier wat bijna op is.',

  lIdeasEmptyTitle: 'Nog geen ideeën',
  lIdeasEmpty: 'Elk parfum begint met een idee: een plek, een sfeer of een paar geuren. Daarna bouw je hier de formule.',

  lTrainEmptyTitle: 'Je hebt nog geen grondstoffen om te ruiken',
  lTrainEmpty: 'Voeg eerst grondstoffen toe. Daarna krijgt elk flesje een code en kun je blind oefenen.',
  lToMaterials: 'Naar grondstoffen',

  lAgreeBefore: 'Door een account te maken ga je akkoord met de ',
  lAgreeTerms: 'voorwaarden',
  lAgreeBetween: '. Hoe we met je gegevens omgaan, lees je in de ',
  lAgreePrivacy: 'privacyverklaring',

  lImportOld: 'Alleen nodig als je de oude Geurlab-app gebruikte.',
  lMetaDescription: 'Maak je eigen parfum: van idee en formule tot wegen, rijpen en etiket. Met IFRA-controle, allergenen en je grondstoffen op één plek.',
  lCardMeta: 'De geurkaart van {name}: geurpiramide, ingrediënten en allergenen.',
  lHome: 'Naar de startpagina',
};

export const en: typeof nl = {
  lWelcome: 'Welcome, {name}',
  lWelcomeNoName: 'Welcome to Scent Lab',
  lWelcomeSub: 'Make your first perfume here in a few steps.',
  lStartTitle: 'Your first perfume',
  lStartCount: '{done} of {total} done',
  lStartDone: 'Done',

  lStepLibrary: 'Set up your materials',
  lStepLibraryHelp: 'Start with {n} common materials, each with a photo, its place in the pyramid and its IFRA limit. Remove what you don’t own later.',
  lStepLibraryHelpPro: 'Bring in your own list from Excel or CSV, or start with {n} common materials.',
  lStepLibraryOwn: 'Import your own list',
  lStepIdea: 'Start an idea',
  lStepIdeaHelp: 'A name, a mood or a few scents is enough.',
  lStepBatch: 'Make your first test batch',
  lStepBatchHelp: 'Build your formula in The Lab, then choose Make batch. You get a weighing list.',
  lStepBatchDo: 'Open The Lab',
  lStepSmell: 'Smell it and take notes',
  lStepSmellHelp: 'Weigh your batch, smell it and save a smell note. That tells you what the next version needs.',
  lStepSmellDo: 'Open your batch',
  lStepFinish: 'Finish your scent',
  lStepFinishHelp: 'Happy with it? Mark the idea as finished.',
  lStepFinishDo: 'Open your idea',

  lLibTitle: 'Start with the starter library',
  lLibHelp: '{n} common materials, each with a photo, its place in the pyramid and its IFRA limit. You can change everything later.',
  lLibAdd: 'Add {n} materials',
  lLibDone: '{n} materials added.',
  lStockUntracked: 'Not tracked yet',
  lStockUntrackedHelp: 'You’re not tracking stock yet. Enter how much you have of a material, and this shows what is running low.',

  lIdeasEmptyTitle: 'No ideas yet',
  lIdeasEmpty: 'Every perfume starts with an idea: a place, a mood or a few scents. Then you build the formula here.',

  lTrainEmptyTitle: 'You have no materials to smell yet',
  lTrainEmpty: 'Add materials first. Each bottle then gets a code, so you can practise blind.',
  lToMaterials: 'Go to materials',

  lAgreeBefore: 'By creating an account you agree to the ',
  lAgreeTerms: 'terms',
  lAgreeBetween: '. How we handle your data is in the ',
  lAgreePrivacy: 'privacy statement',

  lImportOld: 'Only needed if you used the old Geurlab app.',
  lMetaDescription: 'Make your own perfume: from idea and formula to weighing, maturing and label. With IFRA checks, allergens and your materials in one place.',
  lCardMeta: 'The scent card of {name}: scent pyramid, ingredients and allergens.',
  lHome: 'Go to the homepage',
};

export const lText = (nlOn: boolean): typeof nl => (nlOn ? nl : en);
