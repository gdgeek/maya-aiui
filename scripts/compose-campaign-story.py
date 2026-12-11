"""Draw the five new act-ending cards on a 108 by 72 pixel canvas."""

from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

WIDTH, HEIGHT = 108, 72
BLACK, SHADE, LOW, MID, GRAY, PALE, WHITE = (8, 25, 43, 84, 133, 192, 245)
DEST = Path(__file__).resolve().parents[1] / "assets" / "story"


class Panel:
    def __init__(self, seed):
        self.rng = Random(seed)
        self.image = Image.new("L", (WIDTH, HEIGHT), BLACK)
        self.draw = ImageDraw.Draw(self.image)
        for y in range(HEIGHT):
            tone = 21 if y < 24 else 14 if y < 50 else 20
            self.draw.line((0, y, WIDTH - 1, y), tone)
        for _ in range(140):
            self.draw.point((self.rng.randrange(WIDTH), self.rng.randrange(HEIGHT)),
                            self.rng.choice((18, 22, 29, 35)))

    def line(self, points, color=PALE, width=1):
        self.draw.line(points, color, width=width)

    def poly(self, points, fill=PALE, edge=WHITE, width=1):
        self.draw.polygon(points, fill, edge, width=width)

    def box(self, corners, fill=SHADE, edge=GRAY, width=1):
        self.draw.rectangle(corners, fill, edge, width=width)

    def oval(self, corners, fill=PALE, edge=WHITE, width=1):
        self.draw.ellipse(corners, fill, edge, width=width)

    def spark(self, x, y, r, color=PALE):
        self.poly([(x, y-r), (x+1, y-1), (x+r, y), (x+1, y+1),
                   (x, y+r), (x-1, y+1), (x-r, y), (x-1, y-1)], color, color)

    def stars(self):
        for x, y in [(7, 12), (27, 7), (50, 10), (42, 23), (67, 6), (99, 12),
                     (101, 31), (12, 33), (78, 17), (90, 8)]:
            self.spark(x, y, 2 if x % 5 else 3, MID)

    def hatching(self, x, y, span, rows, tone=MID):
        for row in range(rows):
            for col in range(0, span, 5):
                a = x + col + (row % 2) * 2
                self.line([(a, y + row*3), (a + self.rng.randint(1, 3), y + row*3)], tone)

    def ground(self, y):
        self.box((0, y, 107, 71), SHADE, SHADE)
        self.line([(0, y), (107, y)], MID)
        self.hatching(2, y + 3, 103, (71-y)//3, LOW)

    def skyline(self, y):
        for x, w, h in [(0,14,20),(15,13,11),(29,15,20),(45,11,16),(57,14,8),
                        (72,9,26),(82,12,13),(95,13,21)]:
            b = y - h
            self.poly([(x,y),(x,b),(x+w//2,b-4),(x+w,b),(x+w,y)], LOW, MID)
            for i in range(x+3,x+w-1,4):
                self.line([(i,b+4),(i,b+6)], GRAY)
            self.line([(x,b+1),(x+w,b+1)], SHADE)

    def duck(self, x, y, facing=1, eyes="happy", reach=False, hat=True):
        def at(u, v):
            return x+u*facing,y+v

        def shape(coords, fill=PALE, edge=WHITE):
            self.poly([at(u,v) for u,v in coords],fill,edge)

        def stroke(coords, color=BLACK, width=1):
            self.line([at(u,v) for u,v in coords],color,width)

        shape([(-14,14),(-13,5),(-8,1),(2,2),(9,9),(9,18),(6,23),
               (-6,24),(-13,21),(-20,15),(-19,12)], GRAY)
        shape([(-9,19),(4,18),(7,22),(7,26),(13,28),(14,30),(3,30),(1,24),
               (-4,25),(-6,30),(-14,30),(-14,28),(-11,26),(-12,21)], PALE)
        shape([(-12,6),(-15,8),(-25,8),(-20,12),(-23,16),(-12,13),
               (0,11),(4,5),(2,3)], WHITE, BLACK)
        stroke([(-22,9),(-17,11),(-21,13)], GRAY)
        if reach:
            shape([(3,8),(10,10),(17,8),(19,6),(22,7),(23,10),
                   (19,14),(12,15),(7,14)], PALE)
        else:
            shape([(3,9),(11,12),(15,12),(16,16),(10,18),(5,15)], PALE)
        self.oval((x-12,y-14,x+12,y+9),WHITE,BLACK,1)
        shape([(-7,0),(-7,5),(-1,7),(6,7),(11,4),(9,1)], GRAY, WHITE)
        shape([(5,-5),(11,-4),(18,-5),(20,-3),(18,1),(11,3),(4,2),(2,-1)],
              PALE, BLACK)
        stroke([(4,-1),(9,0),(15,-1),(19,-2)], MID)
        if eyes=="happy":
            stroke([(1,-6),(3,-9),(5,-8),(6,-6)], BLACK, 1)
        else:
            stroke([(2,-9),(6,-9),(6,-5),(3,-5),(3,-8)], BLACK, 1)
            if eyes=="think":
                stroke([(1,-12),(4,-13),(7,-11)], BLACK, 1)
        if hat:
            shape([(-15,-11),(-12,-19),(-8,-22),(-2,-23),(4,-20),
                   (8,-20),(12,-13),(14,-12),(13,-9),(7,-7),(-5,-9),(-16,-8)],
                  WHITE, BLACK)
            shape([(-13,-12),(-3,-15),(11,-15),(12,-13),(3,-12),(-13,-10)],
                  LOW, LOW)
            stroke([(-8,-18),(-4,-20)], GRAY)
            stroke([(-14,-9),(-4,-10),(4,-8),(11,-9)], WHITE)

    def moon(self, x, y, r=10, color=WHITE):
        self.oval((x-r,y-r,x+r,y+r),color,color)
        self.oval((x-r+6,y-r-3,x+r+3,y+r-5),BLACK,BLACK)
        self.spark(x+2,y-r+2,1,color)

    def paper(self, points, markings=()):
        self.poly(points,WHITE,PALE)
        for x,y,w in markings:
            self.line([(x,y),(x+w,y)],MID)
        end=points[0]
        self.spark(end[0]-2,end[1]-3,2,GRAY)

    def save(self,name):
        out=self.image.resize((216,144), Image.Resampling.NEAREST)
        out.save(DEST / (name+".png"), optimize=True)


def return_to_sender():
    p = Panel(40)
    p.stars()
    p.skyline(53)
    p.ground(55)
    p.box((68,12,101,37),SHADE,MID)
    p.box((73,16,96,31),BLACK,GRAY)
    p.moon(84,25,6,GRAY)
    p.duck(29,37,eyes="think",reach=True)
    p.poly([(49,54),(100,54),(104,58),(100,61),(53,61),(47,58)],MID,PALE)
    p.poly([(64,50),(66,39),(76,29),(89,29),(98,40),(96,52),(82,58),(69,55)],
           GRAY,PALE)
    p.oval((69,33,94,48),SHADE,WHITE)
    p.moon(84,41,8)
    p.paper([(47,29),(57,24),(69,43),(56,49)],[(51,32,7),(54,37,7),(56,42,6)])
    p.poly([(50,31),(54,28),(59,34),(57,36),(53,36)],MID,MID)
    for x,y,r in [(67,23,3),(99,24,2),(58,17,2),(75,59,2)]:
        p.spark(x,y,r)
    p.save("act-40-return")


def passes_make_a_fan():
    p = Panel(60)
    p.poly([(0,10),(9,3),(44,0),(46,5),(36,12),(31,28),(24,34),(11,35),(4,47),(0,48)],
           LOW,MID)
    p.poly([(75,0),(107,0),(107,53),(95,46),(83,39),(78,18),(70,12)],LOW,MID)
    p.hatching(2,5,34,9,MID)
    p.hatching(82,3,25,11,MID)
    p.ground(60)
    p.poly([(56,68),(106,47),(107,55),(70,71),(56,71)],GRAY,PALE)
    p.duck(24,39,eyes="happy",reach=True)
    for i in range(3):
        p.line([(54,31+i*7),(65,25+i*7),(79,26+i*7),(84,22+i*7)],GRAY)
    p.paper([(42,38),(35,22),(46,18),(54,34)],[(39,25,6),(40,28,7),(43,30,4)])
    p.paper([(46,38),(49,17),(60,19),(57,37)],[(51,23,6),(50,27,6),(50,31,5)])
    p.poly([(76,39),(84,32),(100,31),(101,44),(81,51)],MID,WHITE)
    p.line([(75,35),(100,25),(103,26),(103,30),(76,40)],PALE,2)
    for i in range(4):
        p.line([(78+i*6,35-i*2),(77+i*6,39-i*2)],WHITE,2)
    for x,y in [(84,52),(100,46)]:
        p.oval((x-4,y-4,x+4,y+4),BLACK,WHITE)
        p.line([(x-3,y),(x+3,y)],GRAY)
        p.line([(x,y-3),(x,y+3)],GRAY)
    p.spark(70,45,2)
    p.spark(62,17,2)
    p.save("act-60-wind")


def buns_lose_a_bite():
    p = Panel(80)
    p.stars()
    p.line([(0,13),(23,8),(46,13),(70,8),(107,15)],GRAY)
    for x,y in [(15,11),(31,10),(77,10),(94,12)]:
        p.line([(x,y),(x,y+2)],PALE)
        p.oval((x-5,y+2,x+5,y+11),PALE,GRAY)
        for row in [4,7,9]:
            p.line([(x-4,y+row),(x+4,y+row)],MID)
    p.ground(56)
    p.duck(21,38,reach=True)
    p.duck(91,38,facing=-1,reach=True,hat=False)
    p.oval((32,55,79,68),GRAY,PALE)
    p.oval((36,47,76,64),PALE,WHITE)
    p.oval((41,49,71,60),BLACK,MID)
    p.moon(55,54,5)
    p.poly([(40,50),(39,46),(43,41),(50,37),(55,36),(58,39),(63,41),
            (67,46),(66,51),(60,53),(58,50),(55,51),(52,48),(49,52),(43,53)],
           WHITE,PALE)
    p.oval((51,36,57,41),BLACK,BLACK)
    p.oval((56,38,62,43),BLACK,BLACK)
    p.line([(46,44),(49,42),(52,42)],GRAY)
    p.line([(45,47),(50,45)],GRAY)
    for x,y in [(43,35),(70,30),(68,35),(56,29),(62,57)]:
        p.spark(x,y,2)
    p.save("act-80-bun")


def last_tick_of_the_printer():
    p = Panel(100)
    p.stars()
    p.skyline(47)
    p.ground(55)
    p.box((2,31,41,64),GRAY,WHITE)
    p.poly([(2,31),(7,23),(34,23),(41,31)],PALE,WHITE)
    p.box((9,35,35,49),LOW,WHITE)
    p.line([(15,43),(30,43)],PALE,2)
    p.line([(12,56),(30,56)],LOW,2)
    p.oval((33,53,36,56),PALE,PALE)
    p.poly([(56,54),(57,40),(98,41),(103,54),(91,61),(59,61)],GRAY,WHITE)
    p.box((59,37,98,43),PALE,WHITE)
    p.line([(64,26),(65,44)],MID,2)
    p.line([(94,26),(93,44)],MID,2)
    p.poly([(60,26),(67,19),(94,19),(101,27),(101,30),(60,30)],WHITE,PALE)
    for x in [61,71,81,91]:
        p.poly([(x,27),(x+4,21),(x+8,21),(x+4,29)],GRAY,GRAY)
    for x in [65,92]:
        p.oval((x-6,56,x+6,68),BLACK,WHITE,2)
        p.line([(x-4,62),(x+4,62)],GRAY)
        p.line([(x,58),(x,66)],GRAY)
    p.paper([(30,42),(38,34),(51,34),(58,32),(68,37),(69,42),(58,42),
             (50,45),(38,44)],[(37,40,7),(48,38,5),(56,36,6)])
    p.line([(46,44),(53,39),(57,39),(62,35)],MID)
    p.spark(54,29,2)
    p.spark(64,32,3)
    p.spark(46,38,1)
    p.save("act-100-ticket")


def punch_out():
    p = Panel(120)
    p.stars()
    p.skyline(56)
    p.ground(61)
    p.poly([(0,70),(19,50),(103,50),(107,69),(107,71),(0,71)],MID,GRAY)
    p.hatching(3,68,102,1,GRAY)
    p.duck(35,34,reach=True)
    p.box((73,15,98,39),GRAY,WHITE)
    p.box((76,18,95,31),LOW,PALE)
    p.line([(81,23),(84,23)],WHITE,2)
    p.line([(88,23),(91,23)],WHITE,2)
    p.line([(82,27),(86,29),(90,27)],WHITE)
    p.line([(71,40),(98,40)],MID,2)
    p.paper([(50,52),(94,48),(103,59),(59,67)],[(62,57,15),(65,61,19),(73,53,12)])
    p.line([(62,59),(82,53)],BLACK,1)
    p.line([(64,60),(85,54)],BLACK,1)
    p.poly([(49,46),(52,38),(53,29),(61,27),(66,30),(65,37),(69,41),
            (77,44),(76,48),(52,52),(48,49)],GRAY,WHITE)
    p.poly([(49,49),(74,45),(78,50),(54,55)],WHITE,BLACK)
    p.line([(51,52),(77,48)],LOW,2)
    p.poly([(83,54),(95,54),(95,62),(83,63)],LOW,BLACK)
    p.line([(86,57),(92,57),(89,57),(89,61)],WHITE)
    p.spark(54,55,4)
    p.spark(67,57,3)
    p.spark(65,27,3)
    p.spark(101,51,2)
    p.save("act-120-home")


if __name__ == "__main__":
    return_to_sender()
    passes_make_a_fan()
    buns_lose_a_bite()
    last_tick_of_the_printer()
    punch_out()
