import type { ParsedSong, ParsedSongSection } from '#lib/utils/song-import.ts';
import type { SectionType } from '#lib/types.ts';

type RawSection = [SectionType, string, string];

function hymn(
	title: string,
	author: string,
	key: string | null,
	rawSections: RawSection[]
): ParsedSong {
	const sections: ParsedSongSection[] = rawSections.map(
		([section_type, section_label, lyrics]) => ({
			section_type,
			section_label,
			lyrics
		})
	);
	return {
		title,
		author,
		copyright: 'Public Domain',
		ccli_number: null,
		key,
		sections,
		source: 'Starter Hymns (Public Domain)'
	};
}

/**
 * 30 classic public-domain hymns (all texts published pre-1923; authors/translators died <= 1935).
 */
export const STARTER_HYMNS: ParsedSong[] = [
	hymn('Amazing Grace', 'John Newton', 'G', [
		[
			'verse',
			'Verse 1',
			'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found,\nWas blind, but now I see.'
		],
		[
			'verse',
			'Verse 2',
			"'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed!"
		],
		[
			'verse',
			'Verse 3',
			'Through many dangers, toils and snares,\nI have already come;\nTis grace has brought me safe thus far,\nAnd grace will lead me home.'
		],
		[
			'verse',
			'Verse 4',
			"When we've been there ten thousand years,\nBright shining as the sun,\nWe've no less days to sing God's praise\nThan when we first begun."
		]
	]),
	hymn('Holy, Holy, Holy! Lord God Almighty', 'Reginald Heber', 'D', [
		[
			'verse',
			'Verse 1',
			'Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy! Merciful and mighty!\nGod in three Persons, blessed Trinity!'
		],
		[
			'verse',
			'Verse 2',
			'Holy, holy, holy! All the saints adore Thee,\nCasting down their golden crowns around the glassy sea;\nCherubim and seraphim falling down before Thee,\nWhich wert, and art, and evermore shalt be.'
		],
		[
			'verse',
			'Verse 3',
			'Holy, holy, holy! Though the darkness hide Thee,\nThough the eye of sinful man Thy glory may not see,\nOnly Thou art holy; there is none beside Thee,\nPerfect in power, in love and purity.'
		],
		[
			'verse',
			'Verse 4',
			'Holy, holy, holy! Lord God Almighty!\nAll Thy works shall praise Thy name, in earth, and sky, and sea;\nHoly, holy, holy! Merciful and mighty!\nGod in three Persons, blessed Trinity!'
		]
	]),
	hymn('It Is Well With My Soul', 'Horatio G. Spafford', 'C', [
		[
			'verse',
			'Verse 1',
			'When peace, like a river, attendeth my way,\nWhen sorrows like sea billows roll;\nWhatever my lot, Thou hast taught me to say,\nIt is well, it is well with my soul.'
		],
		['chorus', 'Chorus', 'It is well with my soul,\nIt is well, it is well with my soul.'],
		[
			'verse',
			'Verse 2',
			'Though Satan should buffet, though trials should come,\nLet this blest assurance control,\nThat Christ has regarded my helpless estate,\nAnd hath shed His own blood for my soul.'
		],
		[
			'verse',
			'Verse 3',
			'My sin, oh, the bliss of this glorious thought!\nMy sin, not in part but the whole,\nIs nailed to the cross, and I bear it no more,\nPraise the Lord, praise the Lord, O my soul!'
		],
		[
			'verse',
			'Verse 4',
			'And Lord, haste the day when my faith shall be sight,\nThe clouds be rolled back as a scroll;\nThe trump shall resound, and the Lord shall descend,\nEven so, it is well with my soul.'
		]
	]),
	hymn('Come, Thou Fount of Every Blessing', 'Robert Robinson', 'D', [
		[
			'verse',
			'Verse 1',
			'Come, Thou Fount of every blessing,\nTune my heart to sing Thy grace;\nStreams of mercy, never ceasing,\nCall for songs of loudest praise.'
		],
		[
			'verse',
			'Verse 2',
			'Here I raise my Ebenezer;\nHither by Thy help I come;\nAnd I hope, by Thy good pleasure,\nSafely to arrive at home.'
		],
		[
			'verse',
			'Verse 3',
			'Jesus sought me when a stranger,\nWandering from the fold of God;\nHe, to rescue me from danger,\nInterposed His precious blood.'
		],
		[
			'verse',
			'Verse 4',
			'O to grace how great a debtor\nDaily I am constrained to be!\nLet Thy goodness, like a fetter,\nBind my wandering heart to Thee.'
		]
	]),
	hymn('Be Thou My Vision', 'Mary E. Byrne & Eleanor Hull', 'D', [
		[
			'verse',
			'Verse 1',
			'Be Thou my Vision, O Lord of my heart;\nNaught be all else to me, save that Thou art—\nThou my best thought, by day or by night,\nWaking or sleeping, Thy presence my light.'
		],
		[
			'verse',
			'Verse 2',
			'Be Thou my Wisdom, and Thou my true Word;\nI ever with Thee and Thou with me, Lord;\nThou my great Father, I Thy true son;\nThou in me dwelling, and I with Thee one.'
		],
		[
			'verse',
			'Verse 3',
			'Riches I heed not, nor vain, empty praise,\nThou mine Inheritance, now and always:\nThou and Thou only, first in my heart,\nHigh King of Heaven, my Treasure Thou art.'
		],
		[
			'verse',
			'Verse 4',
			'High King of Heaven, my victory won,\nMay I reach Heaven’s joys, O bright Heaven’s Sun!\nHeart of my own heart, whatever befall,\nStill be my Vision, O Ruler of all.'
		]
	]),
	hymn('Blessed Assurance', 'Fanny J. Crosby', 'D', [
		[
			'verse',
			'Verse 1',
			'Blessed assurance, Jesus is mine!\nO what a foretaste of glory divine!\nHeir of salvation, purchase of God,\nBorn of His Spirit, washed in His blood.'
		],
		[
			'chorus',
			'Chorus',
			'This is my story, this is my song,\nPraising my Savior all the day long;\nThis is my story, this is my song,\nPraising my Savior all the day long.'
		],
		[
			'verse',
			'Verse 2',
			'Perfect submission, perfect delight,\nVisions of rapture now burst on my sight;\nAngels descending, bring from above\nEchoes of mercy, whispers of love.'
		],
		[
			'verse',
			'Verse 3',
			'Perfect submission, all is at rest,\nI in my Savior am happy and blest,\nWatching and waiting, looking above,\nFilled with His goodness, lost in His love.'
		]
	]),
	hymn('What a Friend We Have in Jesus', 'Joseph M. Scriven', 'F', [
		[
			'verse',
			'Verse 1',
			'What a friend we have in Jesus,\nAll our sins and griefs to bear!\nWhat a privilege to carry\nEverything to God in prayer!'
		],
		[
			'verse',
			'Verse 2',
			'Have we trials and temptations?\nIs there trouble anywhere?\nWe should never be discouraged;\nTake it to the Lord in prayer.'
		],
		[
			'verse',
			'Verse 3',
			'Are we weak and heavy laden,\nCumbered with a load of care?\nPrecious Savior, still our refuge—\nTake it to the Lord in prayer.'
		]
	]),
	hymn('Crown Him With Many Crowns', 'Matthew Bridges & Godfrey Thring', 'D', [
		[
			'verse',
			'Verse 1',
			'Crown Him with many crowns,\nThe Lamb upon His throne;\nHark! how the heavenly anthem drowns\nAll music but its own.'
		],
		[
			'verse',
			'Verse 2',
			'Crown Him the Lord of love!\nBehold His hands and side,\nRich wounds, yet visible above,\nIn beauty glorified.'
		],
		[
			'verse',
			'Verse 3',
			'Crown Him the Lord of life!\nWho triumphed o’er the grave,\nAnd rose victorious in the strife\nFor those He came to save.'
		],
		[
			'verse',
			'Verse 4',
			'Crown Him the Lord of years,\nThe Potentate of time,\nCreator of the rolling spheres,\nIneffably sublime.'
		]
	]),
	hymn('A Mighty Fortress Is Our God', 'Martin Luther & Frederick H. Hedge', 'C', [
		[
			'verse',
			'Verse 1',
			'A mighty fortress is our God,\nA bulwark never failing;\nOur helper He, amid the flood\nOf mortal ills prevailing.'
		],
		[
			'verse',
			'Verse 2',
			'Did we in our own strength confide,\nOur striving would be losing;\nWere not the right Man on our side,\nThe Man of God’s own choosing.'
		],
		[
			'verse',
			'Verse 3',
			'And though this world, with devils filled,\nShould threaten to undo us,\nWe will not fear, for God hath willed\nHis truth to triumph through us.'
		],
		[
			'verse',
			'Verse 4',
			'That word above all earthly powers,\nNo thanks to them, abideth;\nThe Spirit and the gifts are ours\nThrough Him who with us sideth.'
		]
	]),
	hymn('Rock of Ages, Cleft for Me', 'Augustus M. Toplady', 'Bb', [
		[
			'verse',
			'Verse 1',
			'Rock of Ages, cleft for me,\nLet me hide myself in Thee;\nLet the water and the blood,\nFrom Thy wounded side which flowed,\nBe of sin the double cure,\nSave from wrath and make me pure.'
		],
		[
			'verse',
			'Verse 2',
			'Not the labors of my hands\nCan fulfill Thy law’s demands;\nCould my zeal no respite know,\nCould my tears forever flow,\nAll for sin could not atone;\nThou must save, and Thou alone.'
		],
		[
			'verse',
			'Verse 3',
			'Nothing in my hand I bring,\nSimply to Thy cross I cling;\nNaked, come to Thee for dress;\nHelpless, look to Thee for grace;\nFoul, I to the fountain fly;\nWash me, Savior, or I die.'
		],
		[
			'verse',
			'Verse 4',
			'While I draw this fleeting breath,\nWhen mine eyes shall close in death,\nWhen I soar to worlds unknown,\nSee Thee on Thy judgment throne,\nRock of Ages, cleft for me,\nLet me hide myself in Thee.'
		]
	]),
	hymn('To God Be the Glory', 'Fanny J. Crosby', 'G', [
		[
			'verse',
			'Verse 1',
			'To God be the glory, great things He has done,\nSo loved He the world that He gave us His Son,\nWho yielded His life an atonement for sin,\nAnd opened the life gate that all may go in.'
		],
		[
			'chorus',
			'Chorus',
			'Praise the Lord, praise the Lord,\nLet the earth hear His voice!\nPraise the Lord, praise the Lord,\nLet the people rejoice!\nO come to the Father, through Jesus the Son,\nAnd give Him the glory, great things He has done.'
		],
		[
			'verse',
			'Verse 2',
			'O perfect redemption, the purchase of blood,\nTo every believer the promise of God;\nThe vilest offender who truly believes,\nThat moment from Jesus a pardon receives.'
		],
		[
			'verse',
			'Verse 3',
			'Great things He has taught us, great things He has done,\nAnd great our rejoicing through Jesus the Son;\nBut purer, and higher, and greater will be\nOur wonder, our transport, when Jesus we see.'
		]
	]),
	hymn('When I Survey the Wondrous Cross', 'Isaac Watts', 'F', [
		[
			'verse',
			'Verse 1',
			'When I survey the wondrous cross\nOn which the Prince of glory died,\nMy richest gain I count but loss,\nAnd pour contempt on all my pride.'
		],
		[
			'verse',
			'Verse 2',
			'Forbid it, Lord, that I should boast,\nSave in the death of Christ my God!\nAll the vain things that charm me most,\nI sacrifice them to His blood.'
		],
		[
			'verse',
			'Verse 3',
			'See from His head, His hands, His feet,\nSorrow and love flow mingled down!\nDid e’er such love and sorrow meet,\nOr thorns compose so rich a crown?'
		],
		[
			'verse',
			'Verse 4',
			'Were the whole realm of nature mine,\nThat were a present far too small;\nLove so amazing, so divine,\nDemands my soul, my life, my all.'
		]
	]),
	hymn('All Creatures of Our God and King', 'St. Francis of Assisi & William H. Draper', 'D', [
		[
			'verse',
			'Verse 1',
			'All creatures of our God and King,\nLift up your voice and with us sing,\nAlleluia! Alleluia!\nThou burning sun with golden beam,\nThou silver moon with softer gleam,\nO praise Him! O praise Him!\nAlleluia! Alleluia! Alleluia!'
		],
		[
			'verse',
			'Verse 2',
			'Thou rushing wind that art so strong,\nYe clouds that sail in Heaven along,\nO praise Him! Alleluia!\nThou rising moon, in praise rejoice,\nYe lights of evening, find a voice,\nO praise Him! O praise Him!\nAlleluia! Alleluia! Alleluia!'
		],
		[
			'verse',
			'Verse 3',
			'Let all things their Creator bless,\nAnd worship Him in humbleness,\nO praise Him! Alleluia!\nPraise, praise the Father, praise the Son,\nAnd praise the Spirit, Three in One,\nO praise Him! O praise Him!\nAlleluia! Alleluia! Alleluia!'
		]
	]),
	hymn('Joy to the World', 'Isaac Watts', 'D', [
		[
			'verse',
			'Verse 1',
			'Joy to the world, the Lord is come!\nLet earth receive her King;\nLet every heart prepare Him room,\nAnd Heaven and nature sing,\nAnd Heaven and nature sing,\nAnd Heaven, and Heaven, and nature sing.'
		],
		[
			'verse',
			'Verse 2',
			'Joy to the earth, the Savior reigns!\nLet men their songs employ;\nWhile fields and floods, rocks, hills and plains\nRepeat the sounding joy,\nRepeat the sounding joy,\nRepeat, repeat, the sounding joy.'
		],
		[
			'verse',
			'Verse 3',
			'No more let sins and sorrows grow,\nNor thorns infest the ground;\nHe comes to make His blessings flow\nFar as the curse is found,\nFar as the curse is found,\nFar as, far as, the curse is found.'
		],
		[
			'verse',
			'Verse 4',
			'He rules the world with truth and grace,\nAnd makes the nations prove\nThe glories of His righteousness,\nAnd wonders of His love,\nAnd wonders of His love,\nAnd wonders, wonders, of His love.'
		]
	]),
	hymn('Silent Night, Holy Night', 'Joseph Mohr & John Freeman Young', 'Bb', [
		[
			'verse',
			'Verse 1',
			'Silent night, holy night!\nAll is calm, all is bright\nRound yon virgin mother and Child.\nHoly Infant, so tender and mild,\nSleep in heavenly peace,\nSleep in heavenly peace.'
		],
		[
			'verse',
			'Verse 2',
			'Silent night, holy night!\nShepherds quake at the sight!\nGlories stream from heaven afar,\nHeavenly hosts sing Alleluia!\nChrist the Savior is born,\nChrist the Savior is born!'
		],
		[
			'verse',
			'Verse 3',
			'Silent night, holy night!\nSon of God, love’s pure light\nRadiant beams from Thy holy face\nWith the dawn of redeeming grace,\nJesus, Lord, at Thy birth,\nJesus, Lord, at Thy birth.'
		]
	]),
	hymn('O Come, All Ye Faithful', 'John Francis Wade & Frederick Oakeley', 'G', [
		[
			'verse',
			'Verse 1',
			'O come, all ye faithful, joyful and triumphant,\nO come ye, O come ye, to Bethlehem.\nCome and behold Him, born the King of angels;'
		],
		[
			'chorus',
			'Chorus',
			'O come, let us adore Him,\nO come, let us adore Him,\nO come, let us adore Him,\nChrist the Lord.'
		],
		[
			'verse',
			'Verse 2',
			'Sing, choirs of angels, sing in exultation;\nO sing, all ye citizens of heaven above!\nGlory to God, all glory in the highest;'
		],
		[
			'verse',
			'Verse 3',
			'Yea, Lord, we greet Thee, born this happy morning;\nJesus, to Thee be all glory given;\nWord of the Father, now in flesh appearing;'
		]
	]),
	hymn('Hark! The Herald Angels Sing', 'Charles Wesley', 'F', [
		[
			'verse',
			'Verse 1',
			'Hark! the herald angels sing,\n"Glory to the newborn King:\nPeace on earth, and mercy mild,\nGod and sinners reconciled!"\nJoyful, all ye nations, rise,\nJoin the triumph of the skies;\nWith th’angelic host proclaim,\n"Christ is born in Bethlehem!"'
		],
		['chorus', 'Chorus', 'Hark! the herald angels sing,\n"Glory to the newborn King!"'],
		[
			'verse',
			'Verse 2',
			'Christ, by highest Heaven adored;\nChrist, the everlasting Lord;\nLate in time behold Him come,\nOffspring of the Virgin’s womb.\nVeiled in flesh the Godhead see;\nHail th’incarnate Deity,\nPleased as man with men to dwell,\nJesus, our Emmanuel.'
		],
		[
			'verse',
			'Verse 3',
			'Hail the heaven-born Prince of Peace!\nHail the Sun of Righteousness!\nLight and life to all He brings,\nRisen with healing in His wings.\nMild He lays His glory by,\nBorn that man no more may die,\nBorn to raise the sons of earth,\nBorn to give them second birth.'
		]
	]),
	hymn('Christ the Lord Is Risen Today', 'Charles Wesley', 'C', [
		[
			'verse',
			'Verse 1',
			'Christ the Lord is risen today, Alleluia!\nSons of men and angels say, Alleluia!\nRaise your joys and triumphs high, Alleluia!\nSing, ye heavens, and earth reply, Alleluia!'
		],
		[
			'verse',
			'Verse 2',
			'Lives again our glorious King, Alleluia!\nWhere, O death, is now thy sting? Alleluia!\nDying once, He all doth save, Alleluia!\nWhere thy victory, O grave? Alleluia!'
		],
		[
			'verse',
			'Verse 3',
			'Love’s redeeming work is done, Alleluia!\nFought the fight, the battle won, Alleluia!\nDeath in vain forbids Him rise, Alleluia!\nChrist has opened paradise, Alleluia!'
		],
		[
			'verse',
			'Verse 4',
			'Soar we now where Christ has led, Alleluia!\nFollowing our exalted Head, Alleluia!\nMade like Him, like Him we rise, Alleluia!\nOurs the cross, the grave, the skies, Alleluia!'
		]
	]),
	hymn('Praise to the Lord, the Almighty', 'Joachim Neander & Catherine Winkworth', 'F', [
		[
			'verse',
			'Verse 1',
			'Praise to the Lord, the Almighty, the King of creation!\nO my soul, praise Him, for He is thy health and salvation!\nAll ye who hear, now to His temple draw near;\nJoin me in glad adoration!'
		],
		[
			'verse',
			'Verse 2',
			'Praise to the Lord, who o’er all things so wondrously reigneth,\nShelters thee under His wings, yea, so gently sustaineth!\nHast thou not seen how thy desires e’er have been\nGranted in what He ordaineth?'
		],
		[
			'verse',
			'Verse 3',
			'Praise to the Lord! O let all that is in me adore Him!\nAll that hath life and breath, come now with praises before Him!\nLet the Amen sound from His people again:\nGladly for aye we adore Him!'
		]
	]),
	hymn('Abide With Me', 'Henry Francis Lyte', 'Eb', [
		[
			'verse',
			'Verse 1',
			'Abide with me; fast falls the eventide;\nThe darkness deepens; Lord with me abide.\nWhen other helpers fail and comforts flee,\nHelp of the helpless, O abide with me.'
		],
		[
			'verse',
			'Verse 2',
			'Swift to its close ebbs out life’s little day;\nEarth’s joys grow dim; its glories pass away;\nChange and decay in all around I see;\nO Thou who changest not, abide with me.'
		],
		[
			'verse',
			'Verse 3',
			'I fear no foe, with Thee at hand to bless;\nIlls have no weight, and tears no bitterness.\nWhere is death’s sting? Where, grave, thy victory?\nI triumph still, if Thou abide with me.'
		],
		[
			'verse',
			'Verse 4',
			'Hold Thou Thy cross before my closing eyes;\nShine through the gloom and point me to the skies.\nHeaven’s morning breaks, and earth’s vain shadows flee;\nIn life, in death, O Lord, abide with me.'
		]
	]),
	hymn('My Hope Is Built on Nothing Less', 'Edward Mote', 'F', [
		[
			'verse',
			'Verse 1',
			'My hope is built on nothing less\nThan Jesus’ blood and righteousness;\nI dare not trust the sweetest frame,\nBut wholly lean on Jesus’ name.'
		],
		[
			'chorus',
			'Chorus',
			'On Christ, the solid Rock, I stand;\nAll other ground is sinking sand,\nAll other ground is sinking sand.'
		],
		[
			'verse',
			'Verse 2',
			'When darkness veils His lovely face,\nI rest on His unchanging grace;\nIn every high and stormy gale,\nMy anchor holds within the veil.'
		],
		[
			'verse',
			'Verse 3',
			'His oath, His covenant, His blood\nSupport me in the whelming flood;\nWhen all around my soul gives way,\nHe then is all my hope and stay.'
		],
		[
			'verse',
			'Verse 4',
			'When He shall come with trumpet sound,\nO may I then in Him be found;\nDressed in His righteousness alone,\nFaultless to stand before the throne.'
		]
	]),
	hymn('Take My Life and Let It Be', 'Frances Ridley Havergal', 'F', [
		[
			'verse',
			'Verse 1',
			'Take my life, and let it be\nConsecrated, Lord, to Thee;\nTake my moments and my days,\nLet them flow in ceaseless praise.'
		],
		[
			'verse',
			'Verse 2',
			'Take my hands, and let them move\nAt the impulse of Thy love;\nTake my feet, and let them be\nSwift and beautiful for Thee.'
		],
		[
			'verse',
			'Verse 3',
			'Take my voice, and let me sing\nAlways, only, for my King;\nTake my lips, and let them be\nFilled with messages from Thee.'
		],
		[
			'verse',
			'Verse 4',
			'Take my love; my Lord, I pour\nAt Thy feet its treasure store.\nTake myself, and I will be\nEver, only, all for Thee.'
		]
	]),
	hymn('There Is a Fountain Filled With Blood', 'William Cowper', 'Bb', [
		[
			'verse',
			'Verse 1',
			'There is a fountain filled with blood\nDrawn from Emmanuel’s veins;\nAnd sinners plunged beneath that flood\nLose all their guilty stains.'
		],
		[
			'verse',
			'Verse 2',
			'The dying thief rejoiced to see\nThat fountain in his day;\nAnd there may I, though vile as he,\nWash all my sins away.'
		],
		[
			'verse',
			'Verse 3',
			'Dear dying Lamb, Thy precious blood\nShall never lose its power\nTill all the ransomed church of God\nBe saved, to sin no more.'
		]
	]),
	hymn('For the Beauty of the Earth', 'Folliott S. Pierpoint', 'G', [
		[
			'verse',
			'Verse 1',
			'For the beauty of the earth,\nFor the glory of the skies,\nFor the love which from our birth\nOver and around us lies:'
		],
		['chorus', 'Chorus', 'Lord of all, to Thee we raise\nThis our hymn of grateful praise.'],
		[
			'verse',
			'Verse 2',
			'For the joy of human love,\nBrother, sister, parent, child,\nFriends on earth and friends above,\nFor all gentle thoughts and mild:'
		],
		[
			'verse',
			'Verse 3',
			'For Thyself, best Gift Divine,\nTo our race so freely given,\nFor that great, great love of Thine,\nPeace on earth, and joy in Heaven:'
		]
	]),
	hymn('O For a Thousand Tongues to Sing', 'Charles Wesley', 'G', [
		[
			'verse',
			'Verse 1',
			'O for a thousand tongues to sing\nMy great Redeemer’s praise,\nThe glories of my God and King,\nThe triumphs of His grace!'
		],
		[
			'verse',
			'Verse 2',
			'Jesus! the name that charms our fears,\nThat bids our sorrows cease;\n’Tis music in the sinner’s ears,\n’Tis life, and health, and peace.'
		],
		[
			'verse',
			'Verse 3',
			'He breaks the power of canceled sin,\nHe sets the prisoner free;\nHis blood can make the foulest clean,\nHis blood availed for me.'
		],
		[
			'verse',
			'Verse 4',
			'My gracious Master and my God,\nAssist me to proclaim,\nTo spread through all the earth abroad\nThe honors of Thy name.'
		]
	]),
	hymn('Doxology (Praise God, from Whom All Blessings Flow)', 'Thomas Ken', 'G', [
		[
			'verse',
			'Verse 1',
			'Praise God, from whom all blessings flow;\nPraise Him, all creatures here below;\nPraise Him above, ye heavenly host;\nPraise Father, Son, and Holy Ghost.\nAmen.'
		]
	]),
	hymn('Nothing But the Blood of Jesus', 'Robert Lowry', 'G', [
		[
			'verse',
			'Verse 1',
			'What can wash away my sin?\nNothing but the blood of Jesus;\nWhat can make me whole again?\nNothing but the blood of Jesus.'
		],
		[
			'chorus',
			'Chorus',
			'Oh! precious is the flow\nThat makes me white as snow;\nNo other fount I know,\nNothing but the blood of Jesus.'
		],
		[
			'verse',
			'Verse 2',
			'For my pardon, this I see,\nNothing but the blood of Jesus;\nFor my cleansing, this my plea,\nNothing but the blood of Jesus.'
		],
		[
			'verse',
			'Verse 3',
			'Nothing can for sin atone,\nNothing but the blood of Jesus;\nNaught of good that I have done,\nNothing but the blood of Jesus.'
		]
	]),
	hymn('Just As I Am', 'Charlotte Elliott', 'D', [
		[
			'verse',
			'Verse 1',
			'Just as I am, without one plea,\nBut that Thy blood was shed for me,\nAnd that Thou bidst me come to Thee,\nO Lamb of God, I come, I come.'
		],
		[
			'verse',
			'Verse 2',
			'Just as I am, and waiting not\nTo rid my soul of one dark blot,\nTo Thee whose blood can cleanse each spot,\nO Lamb of God, I come, I come.'
		],
		[
			'verse',
			'Verse 3',
			'Just as I am, Thou wilt receive,\nWilt welcome, pardon, cleanse, relieve;\nBecause Thy promise I believe,\nO Lamb of God, I come, I come.'
		]
	]),
	hymn('Nearer, My God, to Thee', 'Sarah Flower Adams', 'F', [
		[
			'verse',
			'Verse 1',
			'Nearer, my God, to Thee, nearer to Thee!\nE’en though it be a cross that raiseth me,\nStill all my song shall be,\nNearer, my God, to Thee,\nNearer, my God, to Thee, nearer to Thee!'
		],
		[
			'verse',
			'Verse 2',
			'Though like the wanderer, the sun gone down,\nDarkness be over me, my rest a stone;\nYet in my dreams I’d be\nNearer, my God, to Thee,\nNearer, my God, to Thee, nearer to Thee!'
		],
		[
			'verse',
			'Verse 3',
			'Then, with my waking thoughts bright with Thy praise,\nOut of my stony griefs Bethel I’ll raise;\nSo by my woes to be\nNearer, my God, to Thee,\nNearer, my God, to Thee, nearer to Thee!'
		]
	]),
	hymn("All Hail the Power of Jesus' Name", 'Edward Perronet', 'G', [
		[
			'verse',
			'Verse 1',
			'All hail the power of Jesus’ name!\nLet angels prostrate fall;\nBring forth the royal diadem,\nAnd crown Him Lord of all;\nBring forth the royal diadem,\nAnd crown Him Lord of all!'
		],
		[
			'verse',
			'Verse 2',
			'Ye chosen seed of Israel’s race,\nYe ransomed from the fall,\nHail Him who saves you by His grace,\nAnd crown Him Lord of all;\nHail Him who saves you by His grace,\nAnd crown Him Lord of all!'
		],
		[
			'verse',
			'Verse 3',
			'Let every kindred, every tribe,\nOn this terrestrial ball,\nTo Him all majesty ascribe,\nAnd crown Him Lord of all;\nTo Him all majesty ascribe,\nAnd crown Him Lord of all!'
		]
	])
];
