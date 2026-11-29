// Parole per generare le password: comuni, senza accenti, facili da scrivere sul telefono.
// Più sono, più la password è difficile da indovinare (5 parole da questo elenco: oltre 45 bit).

export const PAROLE = `
abete acero acqua aereo agosto aiuola albero alba alce alga allegro alloro alpe altalena amaca amico ananas ancora
anello anguria anice anitra annaffio antenna ape aprile aquila aquilone arancia arco argento argilla aria armadio
arpa asino asparago astro atlante attore aula autobus autunno avena avvio azzurro bacca badile baffo balcone balena
ballo bambola banana banco bandiera barca barile basilico bastone baule becco benda berretto betulla bicchiere bici
biglia binario biscotto bisonte blocco bolla borgo borsa bosco bottone bracciale brezza brina brodo bruco bufalo
buio burro bussola busta cacao cactus caldo calza camino camicia cammello campana campo canale candela cane
canguro canna canoa cantiere canzone capanna cappello capra caramella carota carrello carta casa cascata castagna
castello castoro catena cavallo cavolo cedro cena cenere cerchio cereale cervo cesto ciabatta cicala cielo ciliegia
cigno cinema cipolla circo civetta cocco coda colle collina colore cometa conchiglia coniglio coperta corallo corda
cornice corona corsa corvo costa cotone cozza crema cresta criceto cristallo croce cubo cucina cuccia cucchiaio
cuoco cuore cupola cuscino dado dalia danza delfino deserto diamante dicembre disco divano dolce domino drago duna
eco edera elica elmo erba estate faggio falco falena fango farfalla farina faro fascia fata favola febbraio felce
felpa ferro festa fetta fiaba fiamma fico fienile filo finestra fiocco fiore fischio fiume flauto foca focaccia
foglia folla fontana foresta formica fornaio forno fragola francobollo frutta fucsia fulmine fumo fungo funivia
gabbiano galassia galleria gallina gallo gambero gatto gazza gelato gelso geranio gesso ghianda ghiaccio giacca
giardino giglio ginepro giocattolo giostra giraffa girasole gita giugno giullare gnomo goccia gomitolo gomma gondola
gonna granchio grano grillo grotta gufo guscio iceberg idea igloo isola lago lama lampada lampo lana lanterna lavagna
leone lepre lettera letto lievito lima limone lince lingotto lino lira libro lucciola luce luglio lumaca luna lupo
macina magnete maggio maglia mais mandarino mandorla mango mantello mappa marea mare marmo marzo maschera matita
mattone medusa mela melone menta mercato merlo mestolo miele mirtillo molla molo mondo montagna mora mosaico muffin
mulino muro muschio musica nastro nave nebbia negozio neve nido noce nocciola nodo nonno notte novembre nuvola oasi
oca occhiale oceano ombra ombrello onda orata orchidea origano orologio orso orto ostrica ottobre ovile pacco padella
pagina paglia palazzo palla palma pancia pane panda panino panna pappagallo parco passero pasta patata pavone pazienza
pecora pellicano penna pentola peperone pepe pera pesca pescatore pettine piano piatto piazza piccione pigna pino
pioggia pipistrello pirata piroga pista pittore pizza platano pollo polpo poltrona pomodoro ponte popcorn porta porto
posta pozzo prato prezzemolo primavera prugna pulce puma quaderno quadro quarzo quercia radice ragno ramo rana
razzo regalo remo renna riccio riso roccia rondine rosa rosmarino rospo rubino ruota ruscello sabbia sacco salice
salmone salvia sapone sardina sasso scala scarpa scatola sciarpa scoiattolo scoglio scrigno scudo sedano sedia segnale
semaforo seme sentiero serra seta settembre sirena slitta soffitta sole sorriso spada spago spiaggia spiga spugna
squalo stagno stella stivale strada sughero suono susina tamburo tappeto tartaruga tasca tasso tazza teatro tenda
terra tesoro tetto tigre timone toast topo torre torta tramonto trapezio treno triangolo tromba trota trottola tucano
tulipano tunnel tuono uccello ulivo uovo uragano uva valigia valle vaniglia vaso vela velluto vento verde vespa viaggio
vigna viola violino vitello volpe vulcano yogurt zaino zebra zenzero zucca zucchina zuppa
`.trim().split(/\s+/);
