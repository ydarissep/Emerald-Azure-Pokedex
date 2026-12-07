async function getSpecies(species){
    footerP("Fetching species")
    const rawSpecies = await fetch(`https://raw.githubusercontent.com/${repo}/include/constants/species.h`)
    const textSpecies = await rawSpecies.text()

    return regexSpecies(textSpecies, species)
}


async function getBaseStats(species){
    const rawBaseStats = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/species_info.h`)
    const textBaseStats = await rawBaseStats.text()

    let [tempSpecies, levelUpLearnsetsConversionTable, teachableLearnsetsConversionTable, eggMoveLearnsetsConversionTable, spriteConversionTable] = regexBaseStats(textBaseStats, species)
    species = tempSpecies

    const rawLevelUpLearnsets = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/level_up_learnsets.h`)
    const textLevelUpLearnsets = await rawLevelUpLearnsets.text()

    species = regexLevelUpLearnsets(textLevelUpLearnsets, levelUpLearnsetsConversionTable, species)

    const rawTeachableLearnsets = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/teachable_learnsets.h`)
    const textTeachableLearnsets = await rawTeachableLearnsets.text()

    species = regexTeachableLearnsets(textTeachableLearnsets, teachableLearnsetsConversionTable, species)

    const rawEggMoves = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/egg_moves.h`)
    const textEggMoves = await rawEggMoves.text()

    species = regexEggMovesLearnsets(textEggMoves, eggMoveLearnsetsConversionTable, species)

    const rawSprite = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/graphics/pokemon.h`)
    const textSprite = await rawSprite.text()
    
    return regexSprite(textSprite, spriteConversionTable, species)
}

async function getLevelUpLearnsets(species){
    const rawLevelUpLearnsets = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/level_up_learnsets.h`)
    const textLevelUpLearnsets = await rawLevelUpLearnsets.text()

    const rawLevelUpLearnsetsPointers = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/level_up_learnset_pointers.h`)
    const textLevelUpLearnsetsPointers = await rawLevelUpLearnsetsPointers.text()


    const levelUpLearnsetsConversionTable = getLevelUpLearnsetsConversionTable(textLevelUpLearnsetsPointers)


    return regexLevelUpLearnsets(textLevelUpLearnsets, levelUpLearnsetsConversionTable, species)
}

async function getTeachableLearnsets(species){
    const rawTeachableLearnsets = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/teachable_learnsets.h`)
    const textTeachableLearnsets = await rawTeachableLearnsets.text()

    const rawTeachableLearnsetsPointers = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/teachable_learnset_pointers.h`)
    const textTeachableLearnsetsPointers = await rawTeachableLearnsetsPointers.text()


    const teachableLearnsetsConversionTable = getTeachableLearnsetsConversionTable(textTeachableLearnsetsPointers)


    return regexTeachableLearnsets(textTeachableLearnsets, teachableLearnsetsConversionTable, species)
}

async function getEvolution(species){
    /*
    const rawEvolution = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/evolution.h`)
    const textEvolution = await rawEvolution.text()
    */

    return regexEvolution(/*textEvolution, */species)
}

async function getForms(species){
    const rawForms = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/form_species_tables.h`)
    const textForms = await rawForms.text()

    return regexForms(textForms, species)
}

async function getTutorMovesLearnsets(species){
    const rawTutorMoves = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/tutor_learnsets.h`)
    const textTutorMoves = await rawTutorMoves.text()

    const rawTutorMovesPointers = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/tutor_learnset_pointers.h`)
    const textTutorMovesPointers = await rawTutorMovesPointers.text()


    const tutorMovesLearnsetsConversionTable = getTutorMovesLearnsetsConversionTable(textTutorMovesPointers)

    return regexTutorMovesLearnsets(textTutorMoves, tutorMovesLearnsetsConversionTable, species)
}

async function getEggMovesLearnsets(species){
    /*
    const rawEggMoves = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/egg_moves.h`)
    const textEggMoves = await rawEggMoves.text()

    const rawEggMovesPointers = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon/egg_move_pointers.h`)
    const textEggMovesPointers = await rawEggMovesPointers.text()


    const eggMovesLearnsetsConversionTable = getEggMovesLearnsetsConversionTable(textEggMovesPointers)


    return regexEggMovesLearnsets(textEggMoves, eggMovesLearnsetsConversionTable, species)
    */
    species = altFormsLearnsets(species, "evolutionLine", "eggMovesLearnsets")
    return altFormsLearnsets(species, "forms", "eggMovesLearnsets")
}

async function getSprite(species){
    const rawFrontPicTable = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/pokemon_graphics/front_pic_table.h`)
    const textFrontPicTable = await rawFrontPicTable.text()

    const rawSprite = await fetch(`https://raw.githubusercontent.com/${repo}/src/data/graphics/pokemon.h`)
    const textSprite = await rawSprite.text()

    const spriteConversionTable = getSpriteConversionTable(textFrontPicTable, species)

    return regexSprite(textSprite, spriteConversionTable, species)
}

async function getChanges(species){
    for(let i = 1; i <= 9; i++){
        const rawChanges = await fetch(`https://raw.githubusercontent.com/rh-hideout/pokeemerald-expansion/master/src/data/pokemon/species_info/gen_${i}_families.h`)
        const textChanges = await rawChanges.text()

        species = regexChanges(textChanges, species)
    }

    return species
}






async function buildSpeciesObj(){
    let species = {}
    species = await getSpecies(species)
    
    species = await initializeSpeciesObj(species)
    species = await getForms(species) // should be called in that order until here
    species = await getBaseStats(species)
    species = await getEvolution(species)
    species = await getChanges(species)
    //species = await getLevelUpLearnsets(species) // done in getBaseStats
    //species = await getTeachableLearnsets(species) // done in getBaseStats
    species = await getEggMovesLearnsets(species) // done in getBaseStats
    species = await getTutorMovesLearnsets(species) // done in getBaseStats
    //species = await getSprite(species) // done in getBaseStats

    await localStorage.setItem("species", LZString.compressToUTF16(JSON.stringify(species)))
    return species
}


function initializeSpeciesObj(species){
    footerP("Initializing species")
    for (const name of Object.keys(species)){
        species[name]["baseHP"] = 0
        species[name]["baseAttack"] = 0
        species[name]["baseDefense"] = 0
        species[name]["baseSpAttack"] = 0
        species[name]["baseSpDefense"] = 0
        species[name]["baseSpeed"] = 0
        species[name]["BST"] = 0
        species[name]["abilities"] = []
        species[name]["type1"] = ""
        species[name]["type2"] = ""
        species[name]["item1"] = ""
        species[name]["item2"] = ""
        species[name]["eggGroup1"] = ""
        species[name]["eggGroup2"] = ""
        species[name]["changes"] = []
        species[name]["levelUpLearnsets"] = []
        species[name]["TMHMLearnsets"] = []
        species[name]["eggMovesLearnsets"] = []
        species[name]["tutorLearnsets"] = []
        species[name]["evolution"] = []
        species[name]["evolutionLine"] = [name]
        species[name]["forms"] = []
        species[name]["sprite"] = ""
        species[name]["catchRate"] = 0
    }
    return species
}


async function fetchSpeciesObj(){
    if(!localStorage.getItem("species"))
        window.species = await buildSpeciesObj()
    else
        window.species = await JSON.parse(LZString.decompressFromUTF16(localStorage.getItem("species")))


    window.sprites = {}
    window.speciesTracker = []

    for(let i = 0, j = Object.keys(species).length; i < j; i++){
        speciesTracker[i] = {}
        speciesTracker[i]["key"] = Object.keys(species)[i]
        speciesTracker[i]["filter"] = []
    }

    tracker = speciesTracker
}