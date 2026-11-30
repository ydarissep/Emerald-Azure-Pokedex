function regexSpecies(textSpecies, species){
    const lines = textSpecies.split("\n")
    let latestID = 0

    lines.forEach(line => {
        const speciesMatch = line.match(/#define\s*(SPECIES_\w+)\s*\(?(\d+|SPECIES_\w*\s*\+\s*\d+)/)
        if (speciesMatch){
            const name = speciesMatch[1]
            let ID = speciesMatch[2]

            species[name] = {}
            species[name]["name"] = name

            if (Number.isInteger(parseInt(ID))){
                latestID = parseInt(ID)
                species[name]["ID"] = latestID
            }
            else if (/\+/.test(ID)){
                latestID++
                species[name]["ID"] = latestID
            }
        }
    })

    return species
}









function regexBaseStats(textBaseStats, species){
    let frontPicConversionTable = {}
    const gMonFrontPicsMatch = textBaseStats.match(/gMon(?:Still)?FrontPic_\w+.*?$/igm)
    if (gMonFrontPicsMatch){
        frontPicConversionTable["restoreSpeciesInfo"] = "\n"
        gMonFrontPicsMatch.forEach(frontPicPath => {
            frontPicConversionTable["restoreSpeciesInfo"] += frontPicPath + "\n"
        })
    }



    // because why not
    let learnsetTable = {}
    const sLearnsetMatch = textBaseStats.match(/(?:s\w+LevelUpLearnset|s\w+TeachableLearnset)\[\].*?}\s*;/igs)
    if (sLearnsetMatch){
        sLearnsetMatch.forEach(learnset => {
            const keyMatch = learnset.match(/s\w+LevelUpLearnset|s\w+TeachableLearnset/i)
            if (keyMatch){
                learnsetTable[keyMatch[0]] = []
                if (/TeachableLearnset/i.test(keyMatch[0])){
                    const moveMatch = learnset.match(/MOVE_\w+/ig)
                    if (moveMatch){
                        moveMatch.forEach(moveName => {
                            if (moveName in moves){
                                learnsetTable[keyMatch[0]].push(moveName)
                            }
                        })
                    }
                }
                else if (/LevelUpLearnset/i.test(keyMatch[0])){
                    const levelMoveMatch = learnset.match(/\d+\s*,\s*MOVE_\w+/ig)
                    if (levelMoveMatch){
                        levelMoveMatch.forEach(levelMove => {
                            const parseLevelMove = levelMove.match(/(\d+)\s*,\s*(MOVE_\w+)/i)
                            if (parseLevelMove){
                                if (parseLevelMove[2] in moves){
                                    learnsetTable[keyMatch[0]].push([parseLevelMove[2], parseInt(parseLevelMove[1])])
                                }
                            }
                        })
                    }
                }
            }
        })
    }









    let lines = textBaseStats.split("\n")
    lines = lines.flatMap(line => /\\\s*$/.test(line) ? [line] : line.split(/,\s*(?=\.\w+\s*=)/))

    const regex = /baseHP|baseAttack|baseDefense|baseSpeed|baseSpAttack|baseSpDefense|types|itemCommon|itemRare|eggGroups|abilities|catchRate|levelUpLearnset|teachableLearnset|eggMoveLearnset|frontPic/
    let stop = false, value, name, defines = {}, define = "", keep = false, argument = [], argumentDefine = [], start = false, defineEggGroups = {}
    let levelUpLearnsetConversionTable = {}, teachableLearnsetsConversionTable = {}, eggMoveLearnsetsConversionTable = {}

    // ---- evolutions ------------------------------------------------------------------------------------------
    // The preprocessor replaced some constants by their value, so the file says
    //     {EVO_ITEM, 215, SPECIES_X}   {IF_GENDER, 0xFE}   {IF_WEATHER, 3}   {IF_MIN_FRIENDSHIP, ((8 >= 7) ? 160 : 220)}
    // where it used to say ITEM_ICE_STONE / MON_FEMALE / WEATHER_RAIN / FRIENDSHIP_EVO_THRESHOLD.
    // These tables put the names back, so the result is the same strings as before.
    // (Taken from the old and the new species_info.h side by side. A number that is not in a table stays a number
    //  and is listed in the console: add it here, or rebuild the table from your include/constants headers.)
    const evolutionNumbers = {
        items: {
            "1": "ITEM_POKE_BALL",
            "211": "ITEM_FIRE_STONE",
            "212": "ITEM_WATER_STONE",
            "213": "ITEM_THUNDER_STONE",
            "214": "ITEM_LEAF_STONE",
            "215": "ITEM_ICE_STONE",
            "216": "ITEM_SUN_STONE",
            "217": "ITEM_MOON_STONE",
            "218": "ITEM_SHINY_STONE",
            "219": "ITEM_DUSK_STONE",
            "220": "ITEM_DAWN_STONE",
            "223": "ITEM_CRACKED_POT",
            "224": "ITEM_CHIPPED_POT",
            "227": "ITEM_DRAGON_SCALE",
            "228": "ITEM_UPGRADE",
            "234": "ITEM_PRISM_SCALE",
            "433": "ITEM_POISON_BARB",
            "442": "ITEM_METAL_COAT",
            "464": "ITEM_SOOTHE_BELL",
            "466": "ITEM_KINGS_ROCK",
            "767": "ITEM_GIMMIGHOUL_COIN",
            "797": "ITEM_LINKING_CORD",
            "798": "ITEM_PEAT_BLOCK",
            "802": "ITEM_UNREMARKABLE_TEACUP",
            "803": "ITEM_MASTERPIECE_TEACUP",
            "815": "ITEM_METAL_ALLOY"
        },
        weather: {
            "3": "WEATHER_RAIN",
            "5": "WEATHER_RAIN_THUNDERSTORM",
            "22": "WEATHER_FOG"
        },
        gender: {
            "0xFE": "MON_FEMALE",
            "0x00": "MON_MALE"
        }
    }
    const missingEvolutionNumbers = new Set()
    const restoreEvolutionName = (table, word) => {
        if (word in table)
            return table[word]
        if (/^(?:0x[0-9a-f]+|\d+)$/i.test(word))
            missingEvolutionNumbers.add(word)
        return word
    }

    mainLoop: for(let i = 0; i < lines.length; i++){
        const line = lines[i].trim()

        if(/SpeciesInfo/i.test(line))
            start = true
        if(/#else/i.test(line))
            stop = true
        if(/#endif/i.test(line))
            stop = false

        if(!stop && start){
            if(/#define/.test(line) || keep){
                const matchDefine = line.match(/#define (.*)/i)
                if(matchDefine){
                    if(!/\\/.test(line)){
                        Object.keys(defines).forEach(testDefine => {
                            const tempDefine = testDefine.match(/(\w+)/)
                            if(tempDefine[1] && line.includes(tempDefine[1])){
                                define = matchDefine[1].replace(testDefine, "").trim()
                                defines[define] = defines[testDefine]
                            }
                        })
                    }
                    else{
                        define = matchDefine[1].replaceAll("\\", "").trim()
                        defines[define] = []
                    }
                }
                else if(keep && define in defines){
                    defines[define].push(line)
                }
                if(/\\/.test(line)){
                    keep = true
                }
                else{
                    keep = false
                }
            }
            else{
                const matchSpecies = line.match(/\[(SPECIES_\w+)\]\s*=/i)
                if(matchSpecies){
                    name = matchSpecies[1]
                    stop = false
                    argument = []
                    argumentDefine = []
                }
                const matchSpeciesInfo = line.match(/\w+_INFO(?:\(.*?\))?/i)
                if(matchSpeciesInfo && !/\\|#define/i.test(line)){
                    matchDefine = matchSpeciesInfo[0].replaceAll(",", "").trim().match(/(\w+)(.*)/)
                    define = matchDefine[1]
                    if(matchDefine[2]){
                        argument = matchDefine[2].match(/\w+/g)
                    }
                    Object.keys(defines).forEach(testDefine => {
                        testDefine = testDefine.match(/(\w+)(.*)/)
                        if(testDefine[1] && testDefine[1] === define){
                            define = testDefine[0]
                            if(testDefine[2]){
                                argumentDefine = testDefine[2].match(/\w+/g)
                            }
                        }
                    })
                    if(define in defines){
                        for(let j = 0; j < defines[define].length; j++){
                            let newLine = defines[define][j].replaceAll(" ", "").replaceAll("}", ",")
                            if(argument){
                                for(let k = 0; k < argument.length; k++){
                                    newLine = newLine.replace(new RegExp(`\\b${argumentDefine[k]}\\b`, "g"), argument[k])
                                }
                            }
                            lines.splice(i+1, 0, newLine)
                        }
                    }
                }

                if(/^\w+/.test(line.trim())){
                    define = ""
                    Object.keys(defines).forEach(testDefine => {
                        const tempDefine = testDefine.match(/(\w+)/)
                        if(tempDefine[1] && line.includes(tempDefine[1])){
                            define = testDefine
                        }
                    })
                    if(define in defines){
                        for(let j = 0; j < defines[define].length; j++){
                            lines.splice(i+1, 0, defines[define][j])
                        }
                    }
                }


                const matchRegex = line.match(regex)                
                if(matchRegex && name in species){
                    let match = matchRegex[0]

                    value = null
                    if(match === "baseHP" || match === "baseAttack" || match === "baseDefense" || match === "baseSpeed" || match === "baseSpAttack" || match === "baseSpDefense" || match === "catchRate"){
                        let matchInt = line.match(/=.*?(\d+)\s*(?=:|,|$)/)
                        if(!matchInt){
                            const macroName = line.match(/=\s*(\w+)/)
                            const macroDefine = macroName && textBaseStats.match(new RegExp(`#define\\s+${macroName[1]}\\b.*$`, "im"))
                            if(macroDefine)
                                matchInt = macroDefine[0].match(/(\d+)\s*(?=:|\)|$)/)
                        }
                        if(matchInt)
                            value = parseInt(matchInt[1])
                    }
                    else if(match === "itemCommon" || match === "itemRare" || match === "eggGroup1" || match === "eggGroup2"){
                        value = line.match(/\w+_\w+/i)
                        if(value)
                            value = value[0]
                    }
                    else if(match === "types" && /\.types/.test(line)){
                        if(!stop){
                            value = line.match(/TYPE_\w+/ig)
                            if (/ARCEUS|SILVALLY/.test(name)){
                                value = [name.replaceAll(/SPECIES_ARCEUS|SPECIES_SILVALLY/g, "TYPE")]
                            }
                            if(value[0]){
                                species[name]["type1"] = value[0]
                            }
                            if(value[1]){
                                species[name]["type2"] = value[1]
                            }
                            else{
                                species[name]["type2"] = value[0]
                            }
                        }
                        continue mainLoop
                    }
                    else if(match === "eggGroups" && /\.eggGroups/.test(line)){
                        if(!stop){
                            value = line.match(/EGG_GROUP_\w+/ig)
                            if (!value){
                                const matchFamillyEggGroups = line.match(/\.eggGroups\s*=\s*(\w+)/i)
                                if (matchFamillyEggGroups){
                                    if (matchFamillyEggGroups[1] in defineEggGroups){
                                        value = defineEggGroups[matchFamillyEggGroups[1]]
                                    }
                                    else{
                                        const findFamillyEggGroups = textBaseStats.match(new RegExp(`#define\\s*${matchFamillyEggGroups[1]}.*?$`, "im"))
                                        if (findFamillyEggGroups){
                                            value = findFamillyEggGroups[0].match(/EGG_GROUP_\w+/ig)
                                            defineEggGroups[matchFamillyEggGroups[1]] = value
                                        }
                                    }
                                }
                            }
                            if(value[0]){
                                species[name]["eggGroup1"] = value[0]
                            }
                            if(value[1]){
                                species[name]["eggGroup2"] = value[1]
                            }
                        }
                        continue mainLoop
                    }
                    else if(match === "abilities" && /\.abilities/.test(line)){
                        value = line.match(/ABILITY_\w+/ig)
                        if(!value){
                            const familyAbilities = line.match(/\.abilities\s*=\s*(\w+)/i)
                            const findFamilyAbilities = familyAbilities && textBaseStats.match(new RegExp(`#define\\s+${familyAbilities[1]}\\b.*$`, "im"))
                            if(findFamilyAbilities)
                                value = findFamilyAbilities[0].match(/ABILITY_\w+/ig)
                        }
                        if(value){
                            for (let i = 0; i < 3; i++){
                                if((value[i] === "ABILITY_NONE" || value[i] === undefined) && i >= 1)
                                    value[i] = value[i-1]
                            }
                        }
                    }
                    else if (match === "levelUpLearnset"){
                        const levelUpLearnsetMatch = line.match(/levelUpLearnset\s*=\s*(s\w+LevelUpLearnset)/i)
                        if (levelUpLearnsetMatch){
                            if (levelUpLearnsetMatch[1] in learnsetTable){
                                species[name]["levelUpLearnsets"] = learnsetTable[levelUpLearnsetMatch[1]]
                            }
                            else{
                                if (levelUpLearnsetMatch[1] in levelUpLearnsetConversionTable){
                                    levelUpLearnsetConversionTable[levelUpLearnsetMatch[1]].push(name)
                                }
                                else{
                                    levelUpLearnsetConversionTable[levelUpLearnsetMatch[1]] = [name]
                                }
                            }
                        }
                    }
                    else if (match === "teachableLearnset"){
                        const teachableLearnsetMatch = line.match(/teachableLearnset\s*=\s*(s\w+TeachableLearnset)/i)
                        if (teachableLearnsetMatch){
                            if (teachableLearnsetMatch[1] in learnsetTable){
                                species[name]["TMHMLearnsets"] = learnsetTable[teachableLearnsetMatch[1]]
                                species[name]["tutorLearnsets"] = learnsetTable[teachableLearnsetMatch[1]]
                            }
                            else{
                                if (teachableLearnsetMatch[1] in teachableLearnsetsConversionTable){
                                    teachableLearnsetsConversionTable[teachableLearnsetMatch[1]].push(name)
                                }
                                else{
                                    teachableLearnsetsConversionTable[teachableLearnsetMatch[1]] = [name]
                                }
                            }
                        }
                    }
                    else if (match === "eggMoveLearnset"){
                        const eggMoveLearnsetMatch = line.match(/eggMoveLearnset\s*=\s*(s\w+EggMoveLearnset)/i)
                        if (eggMoveLearnsetMatch){
                            if (eggMoveLearnsetMatch[1] in eggMoveLearnsetsConversionTable){
                                eggMoveLearnsetsConversionTable[eggMoveLearnsetMatch[1]].push(name)
                            }
                            else{
                                eggMoveLearnsetsConversionTable[eggMoveLearnsetMatch[1]] = [name]
                            }
                        }
                    }
                    else if (match === "frontPic"){
                        const frontPicMatch = line.match(/frontPic\s*=\s*(\w+(?:\s*##\s*\w+)?)/i)
                        if (frontPicMatch){
                            const frontPic = frontPicMatch[1].replace(/\s*##\s*/g, "")   // gMonFrontPic_Unown##A -> gMonFrontPic_UnownA
                            if (frontPic in frontPicConversionTable){
                                frontPicConversionTable[frontPic].push(name)
                            }
                            else{
                                frontPicConversionTable[frontPic] = [name]
                            }
                        }
                    }

                    if(!stop){
                        if(match === "itemCommon"){
                            match = "item1"
                        }
                        else if(match === "itemRare"){
                            match = "item2"   
                        }
                        if(value != null)
                            species[name][match] = value
                    }
                }
                else{
                    // Token pasting left over from macros: SPECIES_SPEWPA_##ICY_SNOW -> SPECIES_SPEWPA_ICY_SNOW
                    const evolutionLine = line.replace(/\s*##\s*/g, "")
 
                    // A line can hold several evolutions: EVOLUTION({EVO_ITEM, ...}, {EVO_ITEM, ...}).
                    // Splitting on every "{EVO_..." gives one chunk per evolution (and each chunk keeps its own CONDITIONS)
                    const evolutionEntries = evolutionLine.split(/\{(?=\s*EVO_\w+)/).slice(1)
                    for (const evolutionEntry of evolutionEntries){
                        const evolutionsMatch = evolutionEntry.match(/^\s*(\w+)\s*,\s*(\w+)\s*,\s*(SPECIES_\w+)/)
                        if(!evolutionsMatch)
                            continue
 
                        const method = evolutionsMatch[1]
                        let condition = evolutionsMatch[2]
                        let targetSpecies = evolutionsMatch[3]

                        // {EVO_ITEM, 215, SPECIES_X}: the item is a number now
                        if (method === "EVO_ITEM")
                            condition = restoreEvolutionName(evolutionNumbers.items, condition)

                        // Every {IF_...} group of this evolution. It is the same in both forms of the file:
                        //   CONDITIONS({IF_TIME, TIME_NIGHT}, {IF_KNOWS_MOVE, MOVE_X})                                   (macro, before)
                        //   ((const struct EvolutionParam[]) { {IF_TIME, TIME_NIGHT}, {IF_KNOWS_MOVE, 5}, {CONDITIONS_END} })   (expanded, now)
                        // {CONDITIONS_END} and { 0xFFFF } are not IF_ groups, so they are skipped on their own.
                        const conditionMatch = evolutionEntry.match(/\{\s*IF_[^{}]*\}/g) // {IF_MIN_FRIENDSHIP, ((8 >= 7) ? 160 : 220)}, {IF_TIME, TIME_NIGHT}
                        if (conditionMatch){
                            for (let c = 0; c < conditionMatch.length; c++){
                                // ((8 >= 7) ? 160 : 220) is what FRIENDSHIP_EVO_THRESHOLD expands to
                                const group = conditionMatch[c].replace(/\(\(\s*\d+\s*>=\s*\d+\s*\)\s*\?\s*\d+\s*:\s*\d+\s*\)/, "FRIENDSHIP_EVO_THRESHOLD")
                                const conditions = group.match(/\w+/g) // IF_MIN_FRIENDSHIP, FRIENDSHIP_EVO_THRESHOLD
                                if (conditions){
                                    for (let w = 0; w < conditions.length; w++){
                                        let word = conditions[w]
                                        if (conditions[0] === "IF_WEATHER" && w === 1)
                                            word = restoreEvolutionName(evolutionNumbers.weather, word)
                                        else if (conditions[0] === "IF_GENDER" && w === 1)
                                            word = restoreEvolutionName(evolutionNumbers.gender, word)
                                        else if (/ITEM/.test(conditions[0]) && w === 1) // IF_HOLD_ITEM_NO_CONSUME, IF_BAG_ITEM_COUNT (item, count): only the item is an id
                                            word = restoreEvolutionName(evolutionNumbers.items, word)
                                        condition += "_" + word.replaceAll(/TIME(?:_)?|WEATHER(?:_)?|IF_MIN_FRIENDSHIP|_EVO_THRESHOLD|^MOVE_|^SPECIES_|^ITEM_|^MON_|^TYPE_/g, "")
                                    }
                                }
                            }
                        }

                        if (!(targetSpecies in species)){
                            const form = Object.keys(species).find(speciesName => speciesName.startsWith(targetSpecies + "_"))
                            if (form){
                                targetSpecies = form
                            }
                        }
 
                        if (targetSpecies in species){
                            species[name]["evolution"].push([method, condition, targetSpecies])
                        }
                    }
                    /*
                    // Token pasting left over from macros: SPECIES_SPEWPA_##ICY_SNOW -> SPECIES_SPEWPA_ICY_SNOW
                    const evolutionLine = line.replace(/\s*##\s* /g, "")
 
                    // A line can hold several evolutions: EVOLUTION({EVO_ITEM, ...}, {EVO_ITEM, ...}).
                    // Splitting on every "{EVO_..." gives one chunk per evolution (and each chunk keeps its own CONDITIONS)
                    const evolutionEntries = evolutionLine.split(/\{(?=\s*EVO_\w+)/).slice(1)
                    for (const evolutionEntry of evolutionEntries){
                        const evolutionsMatch = evolutionEntry.match(/^\s*(\w+)\s*,\s*(\w+)\s*,\s*(SPECIES_\w+)/)
                        if(!evolutionsMatch)
                            continue
 
                        const method = evolutionsMatch[1]
                        let condition = evolutionsMatch[2]
                        let targetSpecies = evolutionsMatch[3]
 
                        const conditionsMatch = evolutionEntry.match(/CONDITIONS\s*\((.*)/) // CONDITIONS({IF_MIN_FRIENDSHIP, FRIENDSHIP_EVO_THRESHOLD}, {IF_TIME, TIME_NIGHT})}
                        if (conditionsMatch){
                            const conditionMatch = conditionsMatch[1].match(/\{[^{}]*\}/g) // {IF_MIN_FRIENDSHIP, FRIENDSHIP_EVO_THRESHOLD}, {IF_TIME, TIME_NIGHT}
                            if (conditionMatch){
                                for (let c = 0; c < conditionMatch.length; c++){
                                    const conditions = conditionMatch[c].match(/\w+/g) // IF_MIN_FRIENDSHIP, FRIENDSHIP_EVO_THRESHOLD
                                    if (conditions){
                                        for (let w = 0; w < conditions.length; w++){
                                            condition += "_" + conditions[w].replaceAll(/TIME(?:_)?|WEATHER(?:_)?|IF_MIN_FRIENDSHIP|_EVO_THRESHOLD|^MOVE_|^SPECIES_|^ITEM_|^MON_|^TYPE_/g, "")
                                        }
                                    }
                                }
                            }
                        }

                        if (!(targetSpecies in species)){
                            const form = Object.keys(species).find(speciesName => speciesName.startsWith(targetSpecies + "_"))
                            if (form){
                                targetSpecies = form
                            }
                        }
 
                        if (targetSpecies in species){
                            species[name]["evolution"].push([method, condition, targetSpecies])
                        }
                    }
                    */
                }
            }
        }
    }
    
    return [getBST(species), levelUpLearnsetConversionTable, teachableLearnsetsConversionTable, eggMoveLearnsetsConversionTable, frontPicConversionTable]
}




















function regexChanges(textChanges, species){
    const speciesMatch = textChanges.match(/\[\s*SPECIES_\w+\s*].*?(?=\[\s*SPECIES_\w+]|$)/igs)
    if(speciesMatch){
        speciesMatch.forEach(speciesInfo => {
            let speciesName = speciesInfo.match(/SPECIES_\w+/)[0]
            if(speciesName in  species){
                ["baseHP", "baseAttack", "baseDefense", "baseSpeed", "baseSpAttack", "baseSpDefense"].forEach(stat => {
                    let value = speciesInfo.match(new RegExp(`\\.${stat}\\s*=.*?(\\d+)\\s*(?=:|,)`, "i"))
                    if(value){
                        value = value[1]
                        if(species[speciesName][stat] != value){
                            species[speciesName]["changes"].push([stat, value])
                        }
                    }
                })

                const typesMatch = speciesInfo.match(/MON_TYPES\(TYPE_\w+(?:\s*,\s*TYPE_\w+)?/i)
                if(typesMatch){
                    const types = typesMatch[0].match(/TYPE_\w+/g)
                    if(types){
                        const type1 = types[0]
                        const type2 = types[1] ??= type1
    
                        if(species[speciesName]["type1"] != type1){
                            species[speciesName]["changes"].push(["type1", type1])
                        }
                        if(species[speciesName]["type2"] != type2){
                            species[speciesName]["changes"].push(["type2", type2])
                        }
                    }
                }

                let abilities = speciesInfo.match(/ABILITY_\w+/g)
                if(abilities){
                    while(abilities.length < 3){
                        abilities.push("ABILITY_NONE")
                    }
                    abilities = abilities.splice(0, 3)

                    if(abilities[1] === "ABILITY_NONE"){
                        abilities[1] = abilities[0]
                    }
                    if(abilities[2] === "ABILITY_NONE"){
                        abilities[2] = abilities[1]
                    }

                    if(species[speciesName]["abilities"].toString() != abilities.toString()){
                        species[speciesName]["changes"].push(["abilities", abilities])
                    }
                }
            }
        })
    }

    return species
}























function getLevelUpLearnsetsConversionTable(textLevelUpLearnsetsPointers){
    const lines = textLevelUpLearnsetsPointers.split("\n")
    let conversionTable = {}

    lines.forEach(line => {

        const matchSpecies = line.match(/SPECIES_\w+/i)
        if(matchSpecies){
            const value = matchSpecies[0]


            const matchConversion = line.match(/s\w+LevelUpLearnset/i)
            if(matchConversion){
                const index = matchConversion[0]


                if(conversionTable[index] === undefined) // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index] = [value]
                else // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index].push(value)
            }
        }
    })
    return conversionTable
}

function regexLevelUpLearnsets(textLevelUpLearnsets, conversionTable, species){
    const lines = textLevelUpLearnsets.split("\n")
    let speciesArray = []

    lines.forEach(line => {
        const matchConversion = line.match(/s\w+LevelUpLearnset/i)
        if(matchConversion){
            const index = matchConversion[0]
            speciesArray = conversionTable[index]
        }


        const matchLevelMove = line.match(/(\d+) *, *(MOVE_\w+)/i)
        if(matchLevelMove && speciesArray){
            const level = parseInt(matchLevelMove[1])
            const move = matchLevelMove[2]
            for(let i = 0; i < speciesArray.length; i++){
                if(move in moves && speciesArray[i] in species)
                    species[speciesArray[i]]["levelUpLearnsets"].push([move, level])
            }
        }
    })

    return altFormsLearnsets(species, "forms", "levelUpLearnsets")
}















function getTeachableLearnsetsConversionTable(textTeachableLearnsetsPointers){
    const lines = textTeachableLearnsetsPointers.split("\n")
    let conversionTable = {}

    lines.forEach(line => {

        const matchSpecies = line.match(/SPECIES_\w+/i)
        if(matchSpecies){
            const value = matchSpecies[0]


            const matchConversion = line.match(/s\w+TeachableLearnset/i)
            if(matchConversion){
                const index = matchConversion[0]


                if(conversionTable[index] === undefined) // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index] = [value]
                else // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index].push(value)
            }
        }
    })
    return conversionTable
}

function regexTeachableLearnsets(textTeachableLearnsets, conversionTable, species){
    const lines = textTeachableLearnsets.split("\n")
    let speciesArray = []

    lines.forEach(line => {
        const matchConversion = line.match(/s\w+TeachableLearnset/i)
        if(matchConversion){
            const index = matchConversion[0]
            speciesArray = conversionTable[index]
        }


        const matchMove = line.match(/MOVE_\w+/i)
        if(matchMove && speciesArray){
            const move = matchMove[0]
            for(let i = 0; i < speciesArray.length; i++){
                if(move in moves){
                    species[speciesArray[i]]["TMHMLearnsets"].push(move)
                    species[speciesArray[i]]["tutorLearnsets"].push(move)
                }
            }
        }
    })
    return species
}


















function regexEvolution(/*textEvolution, */species){
    /*
    const lines = textEvolution.split("\n")
    let name

    lines.forEach(line =>{

        const matchSpecies = line.match(/\[ *(SPECIES_\w+) *\]/i)
        if(matchSpecies)
            name = matchSpecies[1]



        const matchEvoInfo = line.match(/(\w+)\s*,\s*(\w+)\s*,\s*(\w+)/)
        if(matchEvoInfo){
            let method = matchEvoInfo[1]
            const condition = matchEvoInfo[2]
            const targetSpecies = matchEvoInfo[3]
            if(/MAP_\w+\s*}/.test(line)){
                method = method.replace("SPECIFIC_MAP", line.match(/(MAP_\w+)\s*}/)[1])
            }
            species[name]["evolution"].push([method, condition, targetSpecies])
        }
    })
    */


    return getEvolutionLine(species)
}

/*function getEvolutionLine(species){
    for (const name of Object.keys(species)){
        let evolutionLine = [name]

        for(let i = 0; i < evolutionLine.length; i++){
            const targetSpecies = evolutionLine[i]
            for(let j = 0; j < species[evolutionLine[i]]["evolution"].length; j++){
                const targetSpeciesEvo = species[targetSpecies]["evolution"][j][2]
                if(!evolutionLine.includes(targetSpeciesEvo)){
                    evolutionLine.push(targetSpeciesEvo)
                }
            }
        }

        for(let i = 0; i < evolutionLine.length; i++){
            const targetSpecies = evolutionLine[i]
            if(evolutionLine.length > species[targetSpecies]["evolutionLine"].length){
                species[targetSpecies]["evolutionLine"] = evolutionLine
            }
        }
    }

    for (const name of Object.keys(species)){
        species[name]["evolutionLine"] = Array.from(new Set(species[name]["evolutionLine"])) // remove duplicates
    }

    return species
}*/
function getEvolutionLine(species){
    const names = Object.keys(species)
 
    // Union-find: species linked by an evolution (in either direction) end up with the same root,
    // so a family is "everything connected to this species", whatever order the keys are in.
    const root = {}
    for (const name of names)
        root[name] = name
    const find = name => root[name] === name ? name : (root[name] = find(root[name]))
 
    const hasPreEvolution = new Set()
    for (const name of names){
        for (const [, , target] of species[name]["evolution"]){
            root[find(target)] = find(name)
            hasPreEvolution.add(target)
        }
    }
 
    const families = {}
    for (const name of names){
        const familyRoot = find(name)
        if (!families[familyRoot])
            families[familyRoot] = []
        families[familyRoot].push(name)
    }
 
    for (const members of Object.values(families)){
        // Order each family base stage first, then breadth-first down the evolutions: Eevee, Vaporeon, ...
        const line = []
        const seen = new Set()
        const bases = members.filter(name => !hasPreEvolution.has(name))
 
        // "...members" is only a safety net for a family with no base stage (an evolution loop)
        for (const start of [...bases, ...members]){
            if (seen.has(start))
                continue
            seen.add(start)
            const queue = [start]
            for (let i = 0; i < queue.length; i++){
                line.push(queue[i])
                for (const [, , target] of species[queue[i]]["evolution"]){
                    if (!seen.has(target)){
                        seen.add(target)
                        queue.push(target)
                    }
                }
            }
        }
 
        // Every member gets its own copy, so changing one species' line later can't leak into the others
        for (const name of members)
            species[name]["evolutionLine"] = [...line]
    }
 
    return species
}










function regexForms(textForms, species){
    const textFormsMatch = textForms.match(/s\w+SpeciesIdTable.*?(?=FORM_SPECIES_END)/igs)

    textFormsMatch.forEach(formsMatch => {
        const speciesMatch = formsMatch.match(/SPECIES_\w+/gi)
        if (speciesMatch){
            if (speciesMatch.length > 1){
                for (let i = speciesMatch.length - 1; i >= 0; i--){
                    if (!(speciesMatch[i] in species)){
                        speciesMatch.splice(i, 1)
                    }
                }
                for (let i = 0; i < speciesMatch.length; i++){
                    species[speciesMatch[i]]["forms"] = speciesMatch
                }                
            }
        }
    })

    return species
}









function getEggMovesLearnsetsConversionTable(textEggMovesPointers){
    const lines = textEggMovesPointers.split("\n")
    let conversionTable = {}

    lines.forEach(line => {

        const matchSpecies = line.match(/SPECIES_\w+/i)
        if(matchSpecies){
            const value = matchSpecies[0]


            const matchConversion = line.match(/s\w+EggMoveLearnset/i)
            if(matchConversion){
                const index = matchConversion[0]


                if(conversionTable[index] === undefined) // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index] = [value]
                else // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index].push(value)
            }
        }
    })
    return conversionTable
}

function regexEggMovesLearnsets(textEggMoves, conversionTable, species){
    const lines = textEggMoves.split("\n")
    let speciesArray = []

    lines.forEach(line => {
        const matchConversion = line.match(/s\w+EggMoveLearnset/i)
        if(matchConversion){
            const index = matchConversion[0]
            speciesArray = conversionTable[index]
        }


        const matchMove = line.match(/MOVE_\w+/i)
        if(matchMove && speciesArray){
            const move = matchMove[0]
            for(let i = 0; i < speciesArray.length; i++){
                if(move in moves){
                    species[speciesArray[i]]["eggMovesLearnsets"].push(move)
                }
            }
        }
    })

    //species = altFormsLearnsets(species, "evolutionLine", "eggMovesLearnsets")
    //return altFormsLearnsets(species, "forms", "eggMovesLearnsets")
    return species
}









function getSpriteConversionTable(textFrontPicTable, species){
    const lines = textFrontPicTable.split("\n")
    const speciesString = JSON.stringify(Object.keys(species))
    let conversionTable = {}

    lines.forEach(line => {

        const matchConversionSpecies = line.match(/(\w+) *, *(gMonFrontPic_\w+)/i)
        if(matchConversionSpecies){

            const testSpecies = `SPECIES_${matchConversionSpecies[1]}`
            if(speciesString.includes(testSpecies)){
                const species = testSpecies
                const index = matchConversionSpecies[2]

                if(conversionTable[index] === undefined) // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index] = [species]
                else // DO NOT TOUCH THAT FUTURE ME, THIS IS THE WAY, DON'T QUESTION ME
                    conversionTable[index].push(species)
            }
        }
    })

    if(!conversionTable["gMonFrontPic_Alcremie"]){
        conversionTable["gMonFrontPic_Alcremie"] = ["SPECIES_ALCREMIE"]
    }

    return conversionTable
}

function regexSprite(textSprite, conversionTable, species){
    textSprite += conversionTable["restoreSpeciesInfo"]
    const paths = {}   // gMonFrontPic_Bulbasaur -> "bulbasaur/anim_front"   (INCBIN lines)
    const links = {}   // gMonFrontPic_Bulbasaur -> "gMonStillFrontPic_Bulbasaur"   (alias(...) and #define lines)

    textSprite.split("\n").forEach(line => {
        const matchIncbin = line.match(/(gMon(?:Still)?FrontPic_\w+)\s*\[\s*\]\s*=\s*INCBIN_\w+\(\s*"graphics\/pokemon\/(.*?)\./)
        const matchAlias = line.match(/(gMon(?:Still)?FrontPic_\w+)\s+__attribute__\(\(\s*alias\(\s*"(\w+)"/)
        const matchDefine = line.match(/^\s*#\s*define\s+(gMon(?:Still)?FrontPic_\w+)\s+(\w+)\s*$/)

        if (matchIncbin)
            paths[matchIncbin[1]] = matchIncbin[2]
        else if (matchAlias)
            links[matchAlias[1]] = matchAlias[2]
        else if (matchDefine)
            links[matchDefine[1]] = matchDefine[2]
    })

    // last resort for names that only differ by case / underscores (gMonFrontPic_GigalithAZMega vs gMonStillFrontPic_GigalithAzMega)
    const looseName = symbol => symbol.replace(/^gMon(?:Still)?FrontPic_/, "").replaceAll("_", "").toLowerCase()
    const looseTable = {}
    Object.keys(paths).forEach(symbol => {
        const key = looseName(symbol)
        if (!(key in looseTable) || symbol.startsWith("gMonFrontPic_"))
            looseTable[key] = symbol
    })

    function resolve(symbol, seen = new Set()){
        if (seen.has(symbol))
            return null
        seen.add(symbol)

        if (symbol in paths)
            return paths[symbol]
        if (symbol in links)
            return resolve(links[symbol], seen)
        // no own front pic -> the still one (this is what species_info.h does too)
        if (symbol.startsWith("gMonFrontPic_")){
            const path = resolve(symbol.replace("gMonFrontPic_", "gMonStillFrontPic_"), seen)
            if (path)
                return path
        }
        if (looseName(symbol) in looseTable)
            return paths[looseTable[looseName(symbol)]]
        return null
    }

    Object.keys(conversionTable).forEach(symbol => {
        const path = resolve(symbol)
        if (path){
            const url = `https://raw.githubusercontent.com/ydarissep/Emerald-Azure-DexHelper/main/graphics/pokemon/${path}.png`
            conversionTable[symbol].forEach(name => {
                if (species[name])
                    species[name]["sprite"] = url
            })
        }
    })
    return species
}














function altFormsLearnsets(species, input, output){
    for (const name of Object.keys(species)){

        if(species[name][input].length >= 2){

                for (let j = 0; j < species[name][input].length; j++){
                    const targetSpecies = species[name][input][j]
                    

                    if(species[targetSpecies][output].length <= 0){
                        species[targetSpecies][output] = species[name][output]
                    }
                }
        }
    }
    return species
}


function getBST(species){
    for (const name of Object.keys(species)){
        const baseHP = species[name]["baseHP"]
        const baseAttack = species[name]["baseAttack"]
        const baseDefense = species[name]["baseDefense"]
        const baseSpAttack = species[name]["baseSpAttack"]
        const baseSpDefense = species[name]["baseSpDefense"]
        const baseSpeed = species[name]["baseSpeed"]
        const BST = baseHP + baseAttack + baseDefense + baseSpAttack + baseSpDefense + baseSpeed

        species[name]["BST"] = BST

    }
    return species
}