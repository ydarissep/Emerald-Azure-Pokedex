window.repo = "ydarissep/Emerald-Azure-DexHelper/main"
window.checkUpdate = "10 azure"
window.showShinyToggle = true


fetch('https://raw.githubusercontent.com/ydarissep/dex-core/main/index.html').then(async response => {
	return response.text()
}).then(async rawHTMLText => {
	const parser = new DOMParser()

    rawHTMLText = rawHTMLText.replace(`<button id="onlyShowStrategyPokemon" type="button" class="setting">Strategy</button>`, 
        `<button id="onlyNewPokemon" type="button" class="setting">New</button>\n
        <button id="onlyShowStrategyPokemon" type="button" class="setting">Strategy</button>`)

	const doc = parser.parseFromString(rawHTMLText, 'text/html')
    document.querySelector('html').innerHTML = doc.querySelector('html').innerHTML


    document.title = "Azure Dex"
    document.getElementById("footerName").innerText = "Emerald Azure\nYdarissep Pokedex"

    //document.getElementById("speciesPanelTMHMTable").innerHTML = document.getElementById("speciesPanelTMHMTable").innerHTML.replace("TM/HM", "Teachable")
    //document.getElementById("speciesPanelTutorTable").classList.add("hide")


    await fetch("https://raw.githubusercontent.com/ydarissep/dex-core/main/src/global.js").then(async response => {
        return response.text()
    }).then(async text => {
        text += `\n
        onlyNewPokemon.addEventListener("click", () => {
            onlyNewPokemon.classList.toggle("activeSetting")

            for(let i = 0, j = speciesTracker.length; i < j; i++){
                if(onlyNewPokemon.classList.contains("activeSetting")){
                    if(species[speciesTracker[i]["key"]]["ID"] < 1525){
                        speciesTracker[i]["filter"].push("new")
                    }
                }
                else{
                    tracker[i]["filter"] = tracker[i]["filter"].filter(value => value !== "new")
                }
            }
            lazyLoading(true)
        })`
        window.onlyNewPokemon = document.getElementById("onlyNewPokemon")
        await eval.call(window,text)
    }).catch(error => {
        console.warn(error)
    })    

}).catch(error => {
	console.warn(error)
})


