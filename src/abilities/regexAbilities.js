function regexAbilities(textAbilities, abilities){
    const textAbilitiesMatch = textAbilities.match(/\[\s*ABILITY_\w+\s*\].*?(?=\[\s*ABILITY_\w+\s*\]|$)/igs)

    textAbilitiesMatch.forEach(abilityMatch => {
        const ability = abilityMatch.match(/ABILITY_\w+/i)[0]

        abilities[ability] = {}
        abilities[ability]["name"] = ability
        abilities[ability]["ingameName"] = sanitizeString(ability)

        const name = abilityMatch.match(/\.name\s*=.*?"(.*?)"/)
        if (name){
            abilities[ability]["ingameName"] = name[1]
        }

        const description = abilityMatch.match(/\.description\s*=.*?"(.*?)"/)
        if (description){
            abilities[ability]["description"] = description[1].replaceAll("\\n", " ")
        }
    })

    return abilities
}