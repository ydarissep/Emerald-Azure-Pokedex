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














// =====================================================================================================
// regexBaseStats(textBaseStats, species)
//
// Reads species_info.h where every species is a plain C block (no NAME_INFO(...) macro call for a species):
//     [SPECIES_BULBASAUR] = { .baseHP = 45, .types = { TYPE_GRASS, TYPE_POISON }, ... .evolutions = EVOLUTION({...}), },
// The evolutions can be the macro call EVOLUTION({...}) or already expanded to (const struct Evolution[]) { {...} }.
// Constants can be names (ITEM_X) or numbers that the preprocessor put in their place (see evolutionNumbers).
//
// Same job and same result as before:
//   - fills species[name]: baseHP ... baseSpDefense, catchRate, type1/type2, item1/item2, eggGroup1/eggGroup2,
//     abilities, levelUpLearnsets / TMHMLearnsets / tutorLearnsets (when the learnset is written in this file),
//     evolution
//   - returns [getBST(species), levelUpLearnsetConversionTable, teachableLearnsetsConversionTable,
//              eggMoveLearnsetsConversionTable, frontPicConversionTable]
//
// How it works (instead of walking the file line by line):
//   1. find each [SPECIES_X] = { ... } block by matching brackets
//   2. cut the block into its ".field = value" pairs (only commas outside brackets/strings separate fields)
//   3. hand every pair to the small handler for that field name (fieldHandlers below)
// A word inside a description or inside a nested initializer can therefore never be taken for a field,
// and it does not matter whether a species is on 30 lines or on one very long line.
// =====================================================================================================
function regexBaseStats(textBaseStats, species){

    const levelUpLearnsetConversionTable = {}, teachableLearnsetsConversionTable = {}, eggMoveLearnsetsConversionTable = {}, frontPicConversionTable = {}


    // ------------------------------------------ small C helpers ------------------------------------------

    // index of the closing quote of the string that opens at text[i]  ("..." with \" escapes)
    const skipString = (text, i) => {
        for (i++; i < text.length && text[i] !== '"'; i++){
            if (text[i] === "\\")
                i++
        }
        return i
    }

    // index of the bracket that closes the one at text[i]  (() {} []), strings are skipped. -1 if it never closes
    const closeIndex = (text, i) => {
        let depth = 0
        for (; i < text.length; i++){
            const c = text[i]
            if (c === '"')
                i = skipString(text, i)
            else if (c === "(" || c === "{" || c === "[")
                depth++
            else if ((c === ")" || c === "}" || c === "]") && --depth === 0)
                return i
        }
        return -1
    }

    // "a, (b, c), {d, e}"  ->  ["a", "(b, c)", "{d, e}"]      (commas inside brackets or strings do not split)
    const splitTopLevel = text => {
        const parts = []
        let depth = 0, from = 0
        for (let i = 0; i < text.length; i++){
            const c = text[i]
            if (c === '"')
                i = skipString(text, i)
            else if (c === "(" || c === "{" || c === "[")
                depth++
            else if (c === ")" || c === "}" || c === "]")
                depth--
            else if (c === "," && depth === 0){
                parts.push(text.slice(from, i).trim())
                from = i + 1
            }
        }
        const last = text.slice(from).trim()
        if (last !== "")
            parts.push(last)
        return parts
    }

    // C initializer -> nested arrays of strings. The two ways the file writes a list give the same result:
    //   "(const struct Evolution[]) { {EVO_LEVEL, 16, SPECIES_X}, { 0xFFFF }, }"   expanded by the preprocessor
    //   "EVOLUTION({EVO_LEVEL, 16, SPECIES_X})"                                      macro call, left as it is
    //   ->  [["EVO_LEVEL", "16", "SPECIES_X"], ...]          (CONDITIONS({...}, {...}) is read the same way)
    const parseInitializer = text => {
        text = text.trim()
        let inner = text
        while (inner[0] === "(" && closeIndex(inner, 0) === inner.length - 1)      // ((...)) -> (...)
            inner = inner.slice(1, -1).trim()
        inner = inner.replace(/^\(\s*const\s+struct\s+\w+\s*\[\s*\]\s*\)\s*/, "")  // compound literal: (const struct X[]) { ... }
        if (inner[0] === "{" && closeIndex(inner, 0) === inner.length - 1)
            return splitTopLevel(inner.slice(1, -1)).map(parseInitializer)
        const call = inner.match(/^(?:EVOLUTION|CONDITIONS)\s*\(/)                  // EVOLUTION(a, b) -> [a, b]
        if (call && closeIndex(inner, call[0].length - 1) === inner.length - 1)
            return splitTopLevel(inner.slice(call[0].length, -1)).map(parseInitializer)
        return text.replace(/\s+/g, " ") // not a list: an expression, kept as it is written
    }

    // keeps the first branch of every #if / #ifdef / #ifndef ... #elif / #else ... #endif (nesting-safe), drops the other directives
    const keepFirstBranch = text => {
        const kept = [], stack = []   // one entry per open #if: true once its first branch is over
        for (const line of text.split(/\r?\n/)){
            const directive = line.match(/^\s*#\s*(\w+)/)
            if (directive){
                if (/^if/.test(directive[1]))
                    stack.push(false)
                else if (directive[1] === "elif" || directive[1] === "else"){
                    if (stack.length)
                        stack[stack.length - 1] = true
                }
                else if (directive[1] === "endif")
                    stack.pop()
                continue
            }
            if (!stack.some(Boolean))
                kept.push(line)
        }
        return kept.join("\n")
    }

    // table[key] = [..., name]
    const addTo = (table, key, name) => {
        if (key in table)
            table[key].push(name)
        else
            table[key] = [name]
    }

    // Some values are a macro name that the preprocessor left alone (.eggGroups = RALTS_FAMILY_EGG_GROUPS,
    // .baseDefense = AEGISLASH_MAIN_STAT, .abilities = GENGAR_ABILITIES). Their first "#define NAME ..." line is read instead.
    const defineLines = {}
    const defineOf = name => {
        if (!(name in defineLines)){
            const define = textBaseStats.match(new RegExp(`#define\\s+${name}\\b.*$`, "im"))
            defineLines[name] = define ? define[0] : null
        }
        return defineLines[name]
    }
    // "RALTS_FAMILY_EGG_GROUPS, ..." -> the text of its #define (or null)
    const defineOfValue = value => {
        const name = value.match(/^\w+/)
        return name ? defineOf(name[0]) : null
    }


    // ------------------------------------------ frontPic lines kept for later (unchanged) ------------------------------------------
    const gMonFrontPicsMatch = textBaseStats.match(/gMon(?:Still)?FrontPic_\w+.*?$/igm)
    if (gMonFrontPicsMatch)
        frontPicConversionTable["restoreSpeciesInfo"] = "\n" + gMonFrontPicsMatch.join("\n") + "\n"


    // ------------------------------------------ learnsets written in this file ------------------------------------------
    // learnsetTable["sBulbasaurLevelUpLearnset"] = [["MOVE_TACKLE", 1], ...]      learnsetTable["sXTeachableLearnset"] = ["MOVE_X", ...]
    const learnsetTable = {}
    const learnsetsMatch = textBaseStats.match(/(?:s\w+LevelUpLearnset|s\w+TeachableLearnset)\[\].*?}\s*;/igs)
    if (learnsetsMatch){
        for (const learnset of learnsetsMatch){
            const key = learnset.match(/s\w+LevelUpLearnset|s\w+TeachableLearnset/i)[0]
            learnsetTable[key] = []
            if (/TeachableLearnset/i.test(key)){
                for (const move of learnset.match(/MOVE_\w+/ig) || []){
                    if (move in moves)
                        learnsetTable[key].push(move)
                }
            }
            else{
                for (const levelMove of learnset.match(/\d+\s*,\s*MOVE_\w+/ig) || []){
                    const [, level, move] = levelMove.match(/(\d+)\s*,\s*(MOVE_\w+)/i)
                    if (move in moves)
                        learnsetTable[key].push([move, parseInt(level)])
                }
            }
        }
    }


    // ------------------------------------------ evolutions ------------------------------------------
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

    let speciesNames = null   // only built if an evolution target is not a species name as it is
    const evolutionRegex = /TIME(?:_)?|WEATHER(?:_)?|IF_MIN_FRIENDSHIP|_EVO_THRESHOLD|^MOVE_|^SPECIES_|^ITEM_|^MON_|^TYPE_/g

    // .evolutions = (const struct Evolution[]) { {EVO_LEVEL, 0, SPECIES_X, ((const struct EvolutionParam[]) { {IF_TIME, TIME_NIGHT}, {CONDITIONS_END} })}, { 0xFFFF }, }
    //  -> species[name].evolution.push([method, condition, target])  with  condition = "<param>_<cleaned words of every IF_ group>"
    const unreadEvolutions = []
    const readEvolutions = (name, value) => {
        const evolutions = parseInitializer(value.replace(/\s*##\s*/g, "")) // SPECIES_SPEWPA_##ICY_SNOW (token pasting, if the file still has it)
        if (!Array.isArray(evolutions)){
            if (!/^(?:NULL|0)$/.test(value.trim()))
                unreadEvolutions.push(name) // EVOLUTION(...) macro call that was not expanded
            return
        }

        for (const evolution of evolutions){
            if (!Array.isArray(evolution))
                continue
            const [method, param, target, conditionGroups] = evolution
            if (!/^EVO_\w+$/.test(method) || !/^\w+$/.test(param) || !/^SPECIES_\w+$/.test(target))
                continue // { 0xFFFF } = end of the list

            let condition = param
            if (method === "EVO_ITEM")
                condition = restoreEvolutionName(evolutionNumbers.items, condition)

            for (const group of Array.isArray(conditionGroups) ? conditionGroups : []){
                if (!Array.isArray(group) || !/^IF_/.test(group[0]))
                    continue // {CONDITIONS_END}
                // ((8 >= 7) ? 160 : 220) is what FRIENDSHIP_EVO_THRESHOLD expands to
                const words = group.join(",").replace(/\(\(\s*\d+\s*>=\s*\d+\s*\)\s*\?\s*\d+\s*:\s*\d+\s*\)/, "FRIENDSHIP_EVO_THRESHOLD").match(/\w+/g)
                for (let w = 0; w < words.length; w++){
                    let word = words[w]
                    if (words[0] === "IF_WEATHER" && w === 1)
                        word = restoreEvolutionName(evolutionNumbers.weather, word)
                    else if (words[0] === "IF_GENDER" && w === 1)
                        word = restoreEvolutionName(evolutionNumbers.gender, word)
                    else if (/ITEM/.test(words[0]) && w === 1) // IF_HOLD_ITEM_NO_CONSUME, IF_BAG_ITEM_COUNT (item, count): only the item is an id
                        word = restoreEvolutionName(evolutionNumbers.items, word)
                    condition += "_" + word.replaceAll(evolutionRegex, "")
                }
            }

            // a target that is not a species as it is (SPECIES_MOTHIM) becomes its first form (SPECIES_MOTHIM_PLANT)
            let targetSpecies = target
            if (!(targetSpecies in species)){
                speciesNames ??= Object.keys(species)
                const form = speciesNames.find(speciesName => speciesName.startsWith(targetSpecies + "_"))
                if (form)
                    targetSpecies = form
            }
            if (targetSpecies in species)
                species[name]["evolution"].push([method, condition, targetSpecies])
        }
    }


    // ------------------------------------------ one handler per ".field" we care about ------------------------------------------
    // handler(name, value): `value` is the text after "=" (without the comma). To read one more field, add it here.
    const fieldHandlers = {
        types(name, value){
            let types = value.match(/TYPE_\w+/ig) || []
            if (/ARCEUS|SILVALLY/.test(name))
                types = [name.replaceAll(/SPECIES_ARCEUS|SPECIES_SILVALLY/g, "TYPE")]
            if (types[0])
                species[name]["type1"] = types[0]
            if (types[1])
                species[name]["type2"] = types[1]
            else if (types[0])
                species[name]["type2"] = types[0]
        },

        eggGroups(name, value){
            let eggGroups = value.match(/EGG_GROUP_\w+/ig)
            if (!eggGroups)
                eggGroups = (defineOfValue(value) || "").match(/EGG_GROUP_\w+/ig)
            if (eggGroups){
                species[name]["eggGroup1"] = eggGroups[0]
                if (eggGroups[1])
                    species[name]["eggGroup2"] = eggGroups[1]
            }
        },

        abilities(name, value){
            let abilities = value.match(/ABILITY_\w+/ig)
            if (!abilities)
                abilities = (defineOfValue(value) || "").match(/ABILITY_\w+/ig)
            if (abilities){
                for (let i = 1; i < 3; i++){ // [A, NONE, C] -> [A, A, C]   [A] -> [A, A, A]
                    if (abilities[i] === "ABILITY_NONE" || abilities[i] === undefined)
                        abilities[i] = abilities[i - 1]
                }
                species[name]["abilities"] = abilities
            }
        },

        itemCommon(name, value){
            const item = value.match(/\w+_\w+/)
            if (item)
                species[name]["item1"] = item[0]
        },
        itemRare(name, value){
            const item = value.match(/\w+_\w+/)
            if (item)
                species[name]["item2"] = item[0]
        },

        levelUpLearnset(name, value){
            const learnset = value.match(/^(s\w+LevelUpLearnset)/i)
            if (learnset){
                if (learnset[1] in learnsetTable)
                    species[name]["levelUpLearnsets"] = learnsetTable[learnset[1]]
                else
                    addTo(levelUpLearnsetConversionTable, learnset[1], name)
            }
        },
        teachableLearnset(name, value){
            const learnset = value.match(/^(s\w+TeachableLearnset)/i)
            if (learnset){
                if (learnset[1] in learnsetTable){
                    species[name]["TMHMLearnsets"] = learnsetTable[learnset[1]]
                    //species[name]["tutorLearnsets"] = learnsetTable[learnset[1]]
                }
                else
                    addTo(teachableLearnsetsConversionTable, learnset[1], name)
            }
        },
        eggMoveLearnset(name, value){
            const learnset = value.match(/^(s\w+EggMoveLearnset)/i)
            if (learnset)
                addTo(eggMoveLearnsetsConversionTable, learnset[1], name)
        },

        frontPic(name, value){
            const frontPic = value.match(/^(\w+(?:\s*##\s*\w+)?)/) // gMonFrontPic_Unown ##A (token pasting, if the file still has it)
            if (frontPic)
                addTo(frontPicConversionTable, frontPic[1].replace(/\s*##\s*/g, ""), name)
        },

        evolutions: readEvolutions
    }

    // numbers: .baseHP = 45   (a ternary such as ((8 >= 7) ? 90 : 80) gives its first number, like before)
    for (const stat of ["baseHP", "baseAttack", "baseDefense", "baseSpeed", "baseSpAttack", "baseSpDefense", "catchRate"]){
        fieldHandlers[stat] = (name, value) => {
            let number = ("=" + value).match(/=.*?(\d+)\s*(?=:|,|$)/)
            if (!number)
                number = (defineOfValue(value) || "").match(/(\d+)\s*(?=:|\)|$)/)
            if (number)
                species[name][stat] = parseInt(number[1])
        }
    }


    // ------------------------------------------ the species blocks ------------------------------------------
    let blocks = 0, cutShort = false
    const arrayStart = textBaseStats.search(/SpeciesInfo/i) // gSpeciesInfo[] = {   (nothing before this counts)
    if (arrayStart !== -1){
        let text = textBaseStats.slice(arrayStart)
        if (/^[ \t]*#/m.test(text))
            text = keepFirstBranch(text) // no directive is left in the array of this file; this is for a file that has some

        const header = /\[\s*(SPECIES_\w+)\s*\]\s*=\s*\{/g
        let match
        while ((match = header.exec(text))){
            const open = match.index + match[0].length - 1
            const close = closeIndex(text, open)
            if (close === -1){
                console.warn("regexBaseStats: the block of " + match[1] + " is never closed, the rest of the file is ignored")
                cutShort = true
                break
            }
            header.lastIndex = close // the next header is searched after this block
            blocks++

            const name = match[1]
            if (!(name in species))
                continue

            for (const field of splitTopLevel(text.slice(open + 1, close))){
                const pair = field.match(/^\.(\w+)\s*=(?!=)\s*([\s\S]*)$/) // .baseHP = 45
                if (pair && fieldHandlers.hasOwnProperty(pair[1]))
                    fieldHandlers[pair[1]](name, pair[2])
            }
        }

        // every "[SPECIES_X] =" must have been a { ... } block, otherwise it was a macro call that was not expanded
        const written = (text.match(/\[\s*SPECIES_\w+\s*\]\s*=/g) || []).length
        if (written > blocks && !cutShort)
            console.warn("regexBaseStats: " + (written - blocks) + " species are not written as a { ... } block (a NAME_INFO(...) macro call?) and were skipped. This function needs every species to be a plain block")
    }
    if (!blocks)
        console.warn("regexBaseStats: no '[SPECIES_X] = { ... }' block found. This function needs every species to be a plain block")
    if (unreadEvolutions.length)
        console.warn("regexBaseStats: evolutions are neither EVOLUTION({...}) nor an expanded list for " + unreadEvolutions.length + " species, e.g. " + unreadEvolutions.slice(0, 3).join(", "))

    if (missingEvolutionNumbers.size)
        console.warn("Evolution numbers missing from evolutionNumbers (left as numbers):", [...missingEvolutionNumbers].join(", "))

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
                    //species[speciesArray[i]]["tutorLearnsets"].push(move)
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






















function getTutorMovesLearnsetsConversionTable(textTutorMovesPointers){
    const lines = textTutorMovesPointers.split("\n")
    let conversionTable = {}

    lines.forEach(line => {

        const matchSpecies = line.match(/SPECIES_\w+/i)
        if(matchSpecies){
            const value = matchSpecies[0]


            const matchConversion = line.match(/s\w+TutorLearnset/i)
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

function regexTutorMovesLearnsets(textTutorMoves, conversionTable, species){
    const lines = textTutorMoves.split("\n")
    let speciesArray = []

    lines.forEach(line => {
        const matchConversion = line.match(/s\w+TutorLearnset/i)
        if(matchConversion){
            const index = matchConversion[0]
            speciesArray = conversionTable[index]
        }


        const matchMove = line.match(/MOVE_\w+/i)
        if(matchMove && speciesArray){
            const move = matchMove[0]
            for(let i = 0; i < speciesArray.length; i++){
                if(move in moves && speciesArray[i] in species){
                    species[speciesArray[i]]["tutorLearnsets"].push(move)
                }
            }
        }
    })

    //return altFormsLearnsets(species, "forms", "tutorLearnsets")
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