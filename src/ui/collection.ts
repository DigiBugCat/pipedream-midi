import { searchKey, starterTracks, trackName, type MidiFile } from '../music/collection'
import { action, node, icon } from './dom'

export function chooseTracks(body: HTMLElement, songs: MidiFile[], add: (selected: MidiFile[]) => void) {
  const searchBox = node('label','collection-search')
  const search = node('input')
  search.type = 'search'
  search.placeholder = 'Search by song or folder'
  search.ariaLabel = 'Search MIDI files'
  search.autocomplete = 'off'
  searchBox.append(icon('search'),search)
  const selected = new Set<MidiFile>()
  const results = node('div','collection-list')
  const count = node('span')
  count.setAttribute('role','status')
  const clear = action('Clear', 'close', () => {
    selected.clear()
    refresh()
  },'text-button')
  const tools = node('div','spread collection-tools')
  tools.append(count,clear)
  const play = action('Add and play', 'play', () => {
    if (selected.size) add([...selected])
  }, 'pill primary fill')
  const empty = node('p','','No songs match your search.')
  const entries = songs.map((song) => {
    const row = node('label','collection-row')
    const checkbox = node('input')
    checkbox.type = 'checkbox'
    checkbox.ariaLabel = trackName(song.name)
    checkbox.onchange = () => {
      if (checkbox.checked) selected.add(song)
      else selected.delete(song)
      refresh()
    }
    const name = node('span')
    name.append(node('strong','', trackName(song.name)),node('small','',song.folder || song.name))
    row.title = song.folder ? song.folder+' / '+song.name : song.name
    row.append(checkbox,name)
    results.append(row)
    return {song,row,checkbox,key:searchKey(row.title)}
  })
  results.append(empty)
  function refresh(){
    let visible=0
    const term=searchKey(search.value)
    for(const {song,row,checkbox,key} of entries){
      row.hidden=!key.includes(term)
      if(!row.hidden)visible++
      checkbox.checked=selected.has(song)
    }
    empty.hidden=visible>0
    count.textContent=visible.toLocaleString()+(visible===1?' song':' songs')+(selected.size?' · '+selected.size+' selected':'')
    play.disabled=!selected.size
    clear.hidden=!selected.size
  }
  search.oninput=()=>{
    results.scrollTop=0
    refresh()
  }
  body.append(searchBox)
  const favorites=starterTracks(songs)
  if(favorites.length>=2) {
    const names = favorites.map(f=>trackName(f.name)).join(', ')
    const pick = action('Pick RuneScape favorites','playlist',()=>{
      for(const item of favorites)selected.add(item)
      search.value=''
      refresh()
      const index=songs.indexOf(favorites[0])
      entries[index].row.scrollIntoView({block:'nearest'})
    },'text-button')
    pick.title=names
    body.append(pick)
  }
  body.append(tools,results,play)
  refresh()
  if(matchMedia('(pointer:fine)').matches)queueMicrotask(()=>search.focus())
}
