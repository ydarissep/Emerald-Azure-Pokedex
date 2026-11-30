fetch("https://raw.githubusercontent.com/ydarissep/dex-core/main/src/speciesPanelUtility.js").then(response => {
    return response.text()
}).then(text => {
    text = text.replace("let sprite = new Image()", 'const shinyUrl = species[speciesName]["sprite"].replace(/\\w+\\.png/, "front_shiny.png")\nconst shinyImg = await loadImage(shinyUrl)\nif (shinyImg){\nconst out = document.createElement("canvas")\nout.width = 64\nout.height = 64\nconst ctx = out.getContext("2d")\nctx.drawImage(shinyImg, 0, 0)\nspeciesSprite.src = out.toDataURL()\nreturn\n}\nlet sprite = new Image()\n')
    eval.call(window,text)
}).catch(error => {
    console.warn(error)
})


async function loadImage(url){
    try {
        const res = await fetch(url)
        if (!res.ok) return null // 404 = no shiny sprite, fall through to the palette swap
        return await createImageBitmap(await res.blob())
    } catch (e) {
        return null
    }
}