function regexMovesDescription(textMovesDescription, moves){
    const lines = textMovesDescription.split("\n")
    let conversionTable = {}, descriptionFound = false, conversionDescription = undefined

    lines.forEach(line => { // first go to get conversionTable
        const matchMoves = line.match(/\[ *(MOVE_\w+).*\]/i)
        if(matchMoves){
            const move = matchMoves[1]


            const matchConversionDescription = line.match(/s\w+Description/i)
            if(matchConversionDescription){
                const conversionDescription = matchConversionDescription[0]

                if(conversionTable[conversionDescription] === undefined)
                    conversionTable[conversionDescription] = [move]
                else
                    conversionTable[conversionDescription].push(move)
            }
        }
    })

    lines.forEach(line => { // second go with conversionTable
        const matchConversionDescription = line.match(/static *const *u\d+ *(s\w+Description) *\[ *\]/i)
        if(matchConversionDescription && conversionDescription !== matchConversionDescription[1]){
            conversionDescription = matchConversionDescription[1]

            descriptionFound = true
        }

        if(descriptionFound === true){
            const matchDescription = line.match(/"(.*)"/i)
            if(matchDescription){
                const description = matchDescription[1].replaceAll("\\n", " ")

                if(conversionTable[conversionDescription] !== undefined){
                    for(let i = 0; i < conversionTable[conversionDescription].length; i++){
                        moves[conversionTable[conversionDescription][i]]["description"].push(description)
                    }
                }
            }
        }

        if(line.match(";"))
            descriptionFound = false

    })

    return moves
}


function regexMoves(textMoves, moves){
    const textMovesMatch = textMoves.match(/\[\s*MOVE_\w+\s*\].*?(?=\[\s*MOVE_\w+\s*\]|$)/igs)

    textMovesMatch.forEach(moveMatch => {
        const move = moveMatch.match(/MOVE_\w+/i)[0]

        moves[move] = {}
        moves[move]["name"] = move
        moves[move]["changes"] = []
        moves[move]["flags"] = []
        moves[move]["description"] = []
        moves[move]["ingameName"] = sanitizeString(move)


        const power = moveMatch.match(/\.power\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\d+)/)
        if (power){
            moves[move]["power"] = power[1]
        }

        const PP = moveMatch.match(/\.pp\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\d+)/)
        if (PP){
            moves[move]["PP"] = PP[1]
        }

        const accuracy = moveMatch.match(/\.accuracy\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\d+)/)
        if (accuracy){
            moves[move]["accuracy"] = accuracy[1]
        }

        const priority = moveMatch.match(/\.priority\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(-?\d+)/)
        if (priority){
            moves[move]["priority"] = priority[1]
        }

        const chance = moveMatch.match(/\.chance\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\d+)/)
        if (chance){
            moves[move]["chance"] = chance[1]
        }

        const type = moveMatch.match(/\.type\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\w+)/)
        if (type){
            moves[move]["type"] = type[1]
        }

        const category = moveMatch.match(/\.category\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\w+)/)
        if (category){
            if (category[1] == "DAMAGE_CATEGORY_PHYSICAL"){
                moves[move]["split"] = "SPLIT_PHYSICAL"
            }
            else if (category[1] == "DAMAGE_CATEGORY_SPECIAL"){
                moves[move]["split"] = "SPLIT_SPECIAL"
            }
            else{
                moves[move]["split"] = "SPLIT_STATUS"
            }
        }
        
        const flagsMatch = moveMatch.match(/\.\w+\s*=\s*TRUE/ig)
        if (flagsMatch){
            flagsMatch.forEach(flagLine => {
                const flagMatch = flagLine.match(/\.(\w+)\s*=\s*TRUE/)
                if (flagMatch){
                    moves[move]["flags"].push(flagMatch[1].replace(/([A-Z])/g, " $1").replace(/(\d+)/g, " $1"))
                }
            })
        }

        const target = moveMatch.match(/\.target\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\w+)/)
        if (target){
            moves[move]["target"] = target[1]
        }

        const effect = moveMatch.match(/\.effect\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\w+)/)
        if (effect){
            moves[move]["effect"] = effect[1]
        }

        const moveEffect = moveMatch.match(/\.moveEffect\s*=\s*(?:(?:\(\s*)?\w+\s*>=\s*GEN_\d+(?:\s*\))?\s*\?\s*)?(\w+)/)
        if (moveEffect){
            moves[move]["effect"] = moveEffect[1].replace("MOVE_EFFECT", "EFFECT")
        }

        const name = moveMatch.match(/\.name\s*=.*?"(.*?)"/)
        if (name){
            moves[move]["ingameName"] = name[1]
        }

        let description = ""
        let descriptionMatch = moveMatch.match(/\.description\s*=.*?"\s*\)\s*,/s)
        if (descriptionMatch){
            description = descriptionMatch[0].match(/".*?"/g)
            if (description){
                for (let i = 0; i < description.length; i++){
                    description[i] = description[i].replaceAll(/\\n"/g, "").replaceAll(/^"|"$/g, "").replaceAll(/\\n/g, " ")
                }
                moves[move]["description"].push(`${description[0]} `)
                if (description.length >= 3){
                    moves[move]["description"].push(description[description.length - 1])
                }
                else if(description.length == 2){
                    moves[move]["description"].push(description[1])
                }
            }
        }
        else{
            descriptionMatch = moveMatch.match(/\.description\s*=\s*(s\w+Description)/i)
            if (descriptionMatch){
                const descriptionSearch = textMoves.match(new RegExp(`${descriptionMatch[1]}\\[].*?\\"\\s*\\)\\s*\\;`, "s"))
                if (descriptionSearch){
                    description = descriptionSearch[0].match(/".*?"/g)
                    if (description){
                        for (let i = 0; i < description.length; i++){
                            description[i] = description[i].replaceAll(/\\n"/g, "").replaceAll(/^"|"$/g, "").replaceAll(/\\n/g, " ")
                        }
                        moves[move]["description"].push(`${description[0]} `)
                        if (description.length >= 3){
                            moves[move]["description"].push(description[description.length - 1])
                        }
                        else if(description.length == 2){
                            moves[move]["description"].push(description[1])
                        }
                    }
                }
            }
        }

    })

    return normalizeMoves(moves)
}





function setMove(move, change, input, output){
    if(change){
        move["changes"].push([input, output])
        return move
    }
    else{
       if(move[input] === undefined){
            move[input] = output
            return move
       }
    }
    return move
}


function normalizeMoves(moves){

    for (const move of Object.keys(moves)){

        if(moves[move]["power"] === undefined)
            moves[move]["power"] = 0

        if(moves[move]["PP"] === undefined)
            moves[move]["PP"] = 0

        if(moves[move]["type"] === undefined)
            moves[move]["type"] = ""

        if(moves[move]["accuracy"] === undefined)
            moves[move]["accuracy"] = 0

        if(moves[move]["split"] === undefined)
            moves[move]["split"] = ""

        if(moves[move]["chance"] === undefined)
            moves[move]["chance"] = ""

        if(moves[move]["chance"] === undefined)
            moves[move]["chance"] = 0

        if(moves[move]["target"] === undefined)
            moves[move]["target"] = ""

        if(moves[move]["flags"] === undefined)
            moves[move]["flags"] = []

        if(moves[move]["priority"] === undefined)
            moves[move]["priority"] = 0
    }

    return moves
}