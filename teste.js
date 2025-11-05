const fs = require('fs')

const cidadesCarregadas = JSON.parse(fs.readFileSync("Coordenadas.json", "utf-8")).cidades.slice(0,2)

const filtrarNome = (array,nome)=>{
    
}

console.log(cidadesCarregadas)
let nome = "SÃO LEOPOLDO"
